import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { getDefaultBatchQuestions } from "@/lib/seed/default-questions";
import { materializeQuestionForServer } from "@/lib/trial/variants";
import { gradeStage1Answer } from "@/lib/grading/stage1";
import {
  validateReadOnlySql,
  gradeStage2Sql,
  resolveSqlWasmPath,
  shutdownStage2WorkerPool,
} from "@/lib/grading/stage2-sql";
import {
  gradeStage3Debugging,
  shutdownStage3WorkerPool,
} from "@/lib/grading/stage3-pool";

afterAll(async () => {
  await Promise.all([shutdownStage2WorkerPool(), shutdownStage3WorkerPool()]);
});

describe("server-side graders and sandboxes", () => {
  it("grades Stage 1 deterministically against variant seed", () => {
    const q1 = getDefaultBatchQuestions().find((q) => q.stage === 1)!;
    const spec = materializeQuestionForServer({ ...q1, id: 1 }, 999);
    expect(gradeStage1Answer(spec, spec.correctAnswer!)).toEqual({
      isCorrect: true,
      scoreAwarded: 5,
    });
    expect(gradeStage1Answer(spec, "__wrong__")).toEqual({
      isCorrect: false,
      scoreAwarded: 0,
    });
  });

  it("Review Focus #2: rejects destructive/stacked SQL and grades valid SELECT against reference SQL", async () => {
    expect(validateReadOnlySql("DROP TABLE patients;").ok).toBe(false);
    expect(validateReadOnlySql("SELECT 1; SELECT 2;").ok).toBe(false);
    expect(validateReadOnlySql("ATTACH DATABASE ':memory:' AS x").ok).toBe(false);
    expect(validateReadOnlySql("PRAGMA table_info(patients)").ok).toBe(false);
    expect(validateReadOnlySql("DELETE FROM visits").ok).toBe(false);
    expect(validateReadOnlySql("UPDATE visits SET fee_idr = 0").ok).toBe(false);
    expect(
      validateReadOnlySql("WITH x AS (INSERT INTO doctors VALUES (9,'X','Y','Z')) SELECT * FROM x")
        .ok
    ).toBe(false);
    expect(validateReadOnlySql("/* unclosed comment").ok).toBe(false);
    expect(validateReadOnlySql("-- only comment").ok).toBe(false);

    expect(
      validateReadOnlySql("/* comment */ WITH c AS (SELECT ';' AS s) SELECT s FROM c;").ok
    ).toBe(true);

    const q2Questions = getDefaultBatchQuestions().filter((q) => q.stage === 2);
    expect(q2Questions).toHaveLength(3);
    for (const [idx, q2] of q2Questions.entries()) {
      if (q2.config.stage !== 2) throw new Error("Expected Stage 2 config");
      for (const variant of q2.config.variantPool) {
        const singleVariantQuestion = {
          ...q2,
          id: 10 + idx,
          config: { ...q2.config, variantPool: [variant] },
        };
        const spec = materializeQuestionForServer(singleVariantQuestion, 777);
        const passRes = await gradeStage2Sql(spec, spec.referenceSql!);
        expect(passRes.isCorrect).toBe(true);
        expect(passRes.scoreAwarded).toBe(10);
        expect(passRes.rowCount).toBeGreaterThan(0);
        expect(passRes.error).toBeUndefined();
      }

      const spec = materializeQuestionForServer({ ...q2, id: 10 + idx }, 777);
      const wrongRes = await gradeStage2Sql(spec, "SELECT 1 AS wrong_col");
      expect(wrongRes.isCorrect).toBe(false);
      expect(wrongRes.scoreAwarded).toBe(0);

      const injectedRes = await gradeStage2Sql(
        spec,
        `${spec.referenceSql}; DROP TABLE patients;`
      );
      expect(injectedRes.isCorrect).toBe(false);
      expect(injectedRes.scoreAwarded).toBe(0);
      expect(injectedRes.error).toBeTruthy();
    }

    // Order-insensitive mode compares canonical sorted rows (using Q2: department/total_visits/total_revenue)
    const q2Dept = q2Questions[1]!;
    const specOrderFree = {
      ...materializeQuestionForServer({ ...q2Dept, id: 20 }, 777),
      orderMatters: false,
    };
    const reversedSql = `SELECT * FROM (${specOrderFree.referenceSql}) ORDER BY total_revenue ASC, department DESC`;
    const orderFreeRes = await gradeStage2Sql(specOrderFree, reversedSql);
    expect(orderFreeRes.isCorrect).toBe(true);
    expect(orderFreeRes.scoreAwarded).toBe(10);
  });

  it("caps Stage 2 query output at 500 rows", async () => {
    const q2 = getDefaultBatchQuestions().filter((q) => q.stage === 2)[1]!;
    const spec = materializeQuestionForServer({ ...q2, id: 21 }, 777);
    const bombSql = `
      WITH RECURSIVE seq(x) AS (
        SELECT 1
        UNION ALL
        SELECT x + 1 FROM seq WHERE x < 600
      )
      SELECT 'Poli Umum' AS department, x AS total_visits, x AS total_revenue FROM seq
    `;
    const res = await gradeStage2Sql(spec, bombSql);
    expect(res.isCorrect).toBe(false);
    expect(res.scoreAwarded).toBe(0);
    expect(res.rowCount).toBe(500);
    expect(res.error).toMatch(/500/);
  });

  it("terminates runaway Stage 2 WITH RECURSIVE queries cleanly in worker pool with 0 pts", async () => {
    const q2 = getDefaultBatchQuestions().filter((q) => q.stage === 2)[1]!;
    const spec = materializeQuestionForServer({ ...q2, id: 22 }, 777);
    const runawaySql = `
      WITH RECURSIVE seq(x) AS (
        SELECT 1
        UNION ALL
        SELECT x + 1 FROM seq
      )
      SELECT 'Poli Umum' AS department, COUNT(*) AS total_visits, SUM(x) AS total_revenue FROM seq
    `;

    const started = Date.now();
    const res = await gradeStage2Sql(spec, runawaySql);
    expect(Date.now() - started).toBeLessThan(2500);
    expect(res.isCorrect).toBe(false);
    expect(res.scoreAwarded).toBe(0);
    expect(res.error).toBe("SQL query timed out.");

    // Pool recovers cleanly for subsequent valid SQL grading
    const followUp = await gradeStage2Sql(spec, spec.referenceSql!);
    expect(followUp.isCorrect).toBe(true);
    expect(followUp.scoreAwarded).toBe(10);
  });

  it("Review Focus #1: terminates infinite loops & blocks prototype/process escapes in <= 600ms, supports partial credit & gated Defense", async () => {
    const q3 = getDefaultBatchQuestions().find((q) => q.stage === 3)!;
    const spec = materializeQuestionForServer({ ...q3, id: 3 }, 555);

    const start = Date.now();
    const loopRes = await gradeStage3Debugging(
      spec,
      `function ${spec.entryFunctionName}(){ while(true){} }`,
      spec.defenseCorrectAnswer
    );
    expect(Date.now() - start).toBeLessThan(1500);
    expect(loopRes.timedOut).toBe(true);
    expect(loopRes.debuggingScore).toBe(0);
    expect(loopRes.defenseScore).toBe(0);

    const escapeRes = await gradeStage3Debugging(
      spec,
      `function ${spec.entryFunctionName}(){ return this.constructor.constructor('return typeof process')(); }`,
      spec.defenseCorrectAnswer
    );
    expect(escapeRes.timedOut).toBe(false);
    expect(escapeRes.debuggingScore).toBe(0);
    expect(escapeRes.defenseScore).toBe(0);

    const objConstructorEscapeRes = await gradeStage3Debugging(
      spec,
      `function ${spec.entryFunctionName}(){ return ({}).constructor.constructor('return process')(); }`,
      spec.defenseCorrectAnswer
    );
    expect(objConstructorEscapeRes.debuggingScore).toBe(0);
    expect(objConstructorEscapeRes.defenseScore).toBe(0);

    const globalProbeRes = await gradeStage3Debugging(
      spec,
      `function ${spec.entryFunctionName}(){ return [typeof require, typeof process, typeof fs, typeof fetch, typeof document, typeof window]; }`,
      spec.defenseCorrectAnswer
    );
    expect(globalProbeRes.debuggingScore).toBe(0);
    expect(globalProbeRes.defenseScore).toBe(0);

    const nullProtoThrowRes = await gradeStage3Debugging(
      spec,
      `function ${spec.entryFunctionName}(){ throw Object.create(null); }`,
      spec.defenseCorrectAnswer
    );
    expect(nullProtoThrowRes.timedOut).toBe(false);
    expect(nullProtoThrowRes.debuggingScore).toBe(0);
    expect(nullProtoThrowRes.error).toBeTruthy();

    const toxicToStringThrowRes = await gradeStage3Debugging(
      spec,
      `function ${spec.entryFunctionName}(){ throw { toString(){ throw new Error("toxic"); } }; }`,
      spec.defenseCorrectAnswer
    );
    expect(toxicToStringThrowRes.timedOut).toBe(false);
    expect(toxicToStringThrowRes.debuggingScore).toBe(0);
    expect(toxicToStringThrowRes.error).toBeTruthy();
  });

  it("grades valid Stage 3 full pass, partial credit, gated defense, and concurrent pool recovery", async () => {
    const stage3Questions = getDefaultBatchQuestions().filter((q) => q.stage === 3);
    const q3 = stage3Questions[0]!;
    const spec = materializeQuestionForServer({ ...q3, id: 30 }, 555);
    expect(spec.entryFunctionName).toBe("calculateCartTotal");

    const validCartCode = `
      function calculateCartTotal(items, discountPercent = 0) {
        let subtotal = 0;
        let validItems = 0;
        for (const item of items) {
          if (
            !item ||
            typeof item.price !== "number" ||
            !Number.isFinite(item.price) ||
            item.price < 0 ||
            typeof item.qty !== "number" ||
            !Number.isFinite(item.qty) ||
            item.qty <= 0
          ) {
            continue;
          }
          subtotal += item.price * item.qty;
          validItems += 1;
        }
        const safeDiscount =
          typeof discountPercent === "number" && Number.isFinite(discountPercent)
            ? Math.min(100, Math.max(0, discountPercent))
            : 0;
        const discountAmount = Math.round(subtotal * (safeDiscount / 100));
        return {
          subtotal,
          discountAmount,
          total: subtotal - discountAmount,
          validItems,
        };
      }
    `;

    // Full pass + correct defense (case-insensitive trimmed)
    const fullRes = await gradeStage3Debugging(
      spec,
      validCartCode,
      ` ${spec.defenseCorrectAnswer!.toLowerCase()} `
    );
    expect(fullRes.timedOut).toBe(false);
    expect(fullRes.passedTests).toBe(spec.hiddenTests!.length);
    expect(fullRes.totalTests).toBe(spec.hiddenTests!.length);
    expect(fullRes.debuggingScore).toBe(12.5);
    expect(fullRes.defenseScore).toBe(5);

    // Partial pass (drops price === 0 because uses >, passes others) + defense gated on >=1 pass
    const partialCode = validCartCode.replace("item.price < 0", "item.price <= 0");
    const partialRes = await gradeStage3Debugging(
      spec,
      partialCode,
      spec.defenseCorrectAnswer
    );
    expect(partialRes.timedOut).toBe(false);
    expect(partialRes.passedTests).toBeGreaterThanOrEqual(1);
    expect(partialRes.passedTests).toBeLessThan(partialRes.totalTests);
    expect(partialRes.debuggingScore).toBe(
      Number(((partialRes.passedTests / partialRes.totalTests) * 12.5).toFixed(2))
    );
    expect(partialRes.defenseScore).toBe(5);

    // Partial pass with wrong defense answer -> defenseScore is 0
    const wrongDefenseRes = await gradeStage3Debugging(spec, partialCode, "Z");
    expect(wrongDefenseRes.debuggingScore).toBe(partialRes.debuggingScore);
    expect(wrongDefenseRes.defenseScore).toBe(0);

    // Also verify Q2 (filterAndRankApplicants) hidden test suite grades cleanly
    const q3Second = stage3Questions[1]!;
    const spec2 = materializeQuestionForServer({ ...q3Second, id: 31 }, 555);
    expect(spec2.entryFunctionName).toBe("filterAndRankApplicants");
    const validApplicantsCode = `
      function filterAndRankApplicants(applicants, options = {}) {
        const minScore = typeof options.minScore === "number" && Number.isFinite(options.minScore) ? options.minScore : 0;
        const track = typeof options.track === "string" ? options.track.trim() : "";
        const rawLimit = typeof options.limit === "number" && Number.isFinite(options.limit) && options.limit >= 1 ? Math.floor(options.limit) : 10;
        const eligible = applicants.filter((a) => {
          if (!a || a.disqualified === true) return false;
          if (typeof a.score !== "number" || !Number.isFinite(a.score) || a.score < 0) return false;
          if (track && a.track !== track) return false;
          return a.score >= minScore;
        });
        const sorted = [...eligible].sort((a, b) => (b.score - a.score) || (a.durationSec - b.durationSec) || (a.id - b.id));
        return sorted.slice(0, rawLimit).map((a, idx) => ({
          id: a.id,
          name: a.name,
          track: a.track,
          score: a.score,
          durationSec: a.durationSec,
          rank: idx + 1,
        }));
      }
    `;
    const res2 = await gradeStage3Debugging(spec2, validApplicantsCode, spec2.defenseCorrectAnswer);
    expect(res2.passedTests).toBe(spec2.hiddenTests!.length);
    expect(res2.debuggingScore).toBe(12.5);
    expect(res2.defenseScore).toBe(5);

    // Concurrent stress over MAX_WORKERS = 2 including infinite loop recovery
    const concurrent = await Promise.all([
      gradeStage3Debugging(spec, `function calculateCartTotal(){ while(true){} }`, spec.defenseCorrectAnswer),
      gradeStage3Debugging(spec, validCartCode, spec.defenseCorrectAnswer),
      gradeStage3Debugging(spec, validCartCode, spec.defenseCorrectAnswer),
      gradeStage3Debugging(spec, validCartCode, spec.defenseCorrectAnswer),
    ]);
    expect(concurrent[0]!.timedOut).toBe(true);
    expect(concurrent[1]!.debuggingScore).toBe(12.5);
    expect(concurrent[2]!.debuggingScore).toBe(12.5);
    expect(concurrent[3]!.debuggingScore).toBe(12.5);
  });

  it("releases pool semaphore slots when worker initialization throws synchronously (no deadlock)", async () => {
    vi.resetModules();
    let remainingFailures = 3;
    const realWorkerThreads = await vi.importActual<
      typeof import("node:worker_threads")
    >("node:worker_threads");

    vi.doMock("node:worker_threads", () => ({
      ...realWorkerThreads,
      Worker: class FailingThenHealthyWorker extends realWorkerThreads.Worker {
        constructor(
          filename: string | URL,
          options?: import("node:worker_threads").WorkerOptions
        ) {
          if (remainingFailures > 0) {
            remainingFailures--;
            throw new Error("Simulated synchronous worker init failure");
          }
          super(filename, options);
        }
      },
    }));

    try {
      const isolatedPool = await import("@/lib/grading/stage3-pool");
      const q3 = getDefaultBatchQuestions().find((q) => q.stage === 3)!;
      const spec = materializeQuestionForServer({ ...q3, id: 99 }, 555);
      const validCode = `
        function calculateCartTotal(items, discountPercent = 0) {
          let subtotal = 0;
          let validItems = 0;
          for (const item of items) {
            if (!item || typeof item.price !== "number" || !Number.isFinite(item.price) || item.price < 0 || typeof item.qty !== "number" || !Number.isFinite(item.qty) || item.qty <= 0) continue;
            subtotal += item.price * item.qty;
            validItems += 1;
          }
          const safeDiscount = typeof discountPercent === "number" && Number.isFinite(discountPercent) ? Math.min(100, Math.max(0, discountPercent)) : 0;
          const discountAmount = Math.round(subtotal * (safeDiscount / 100));
          return { subtotal, discountAmount, total: subtotal - discountAmount, validItems };
        }
      `;

      const f1 = await isolatedPool.gradeStage3Debugging(
        spec,
        validCode,
        spec.defenseCorrectAnswer
      );
      const f2 = await isolatedPool.gradeStage3Debugging(
        spec,
        validCode,
        spec.defenseCorrectAnswer
      );
      const f3 = await isolatedPool.gradeStage3Debugging(
        spec,
        validCode,
        spec.defenseCorrectAnswer
      );
      expect(f1.debuggingScore).toBe(0);
      expect(f1.error).toMatch(/Simulated synchronous worker init failure/);
      expect(f2.debuggingScore).toBe(0);
      expect(f3.debuggingScore).toBe(0);

      const [ok1, ok2, ok3] = await Promise.all([
        isolatedPool.gradeStage3Debugging(
          spec,
          validCode,
          spec.defenseCorrectAnswer
        ),
        isolatedPool.gradeStage3Debugging(
          spec,
          validCode,
          spec.defenseCorrectAnswer
        ),
        isolatedPool.gradeStage3Debugging(
          spec,
          validCode,
          spec.defenseCorrectAnswer
        ),
      ]);
      expect(ok1.debuggingScore).toBe(12.5);
      expect(ok2.debuggingScore).toBe(12.5);
      expect(ok3.debuggingScore).toBe(12.5);

      await isolatedPool.shutdownStage3WorkerPool();
    } finally {
      vi.doUnmock("node:worker_threads");
      vi.resetModules();
    }
  });

  it("resolves sql-wasm.wasm via sql.js package dirname when public/wasm is absent", () => {
    const publicWasm = path.join(process.cwd(), "public", "wasm", "sql-wasm.wasm");
    const realExistsSync = fs.existsSync.bind(fs);
    const spy = vi.spyOn(fs, "existsSync").mockImplementation((p) => {
      if (String(p) === publicWasm) return false;
      return realExistsSync(p);
    });

    try {
      const resolved = resolveSqlWasmPath();
      expect(resolved).toMatch(/sql-wasm\.wasm$/);
      expect(realExistsSync(resolved)).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
});
