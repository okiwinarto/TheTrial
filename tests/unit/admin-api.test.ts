import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import bcrypt from "bcryptjs";
import {
  adminLoginSchema,
  applySafeVariantParams,
  batchActionSchema,
  bulkParticipantsSchema,
  createBatchSchema,
  participantActionSchema,
  questionCreateStage1Schema,
  questionUpdateSchema,
  rescaleStage3Points,
  resolveBatchTransition,
} from "@/lib/validation/admin-schemas";
import { getClientIp } from "@/lib/api/http";
import { resetInMemoryRateLimits } from "@/lib/rate-limit";
import { getDefaultBatchQuestions } from "@/lib/seed/default-questions";
import { materializeQuestionForClient, materializeQuestionForServer } from "@/lib/trial/variants";

const mockCookieGet = vi.fn();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: mockCookieGet,
  }),
}));

describe("admin API schemas and lifecycle guards", () => {
  const originalSessionSecret = process.env.SESSION_SECRET;
  const originalAdminHash = process.env.ADMIN_PASSWORD_HASH;
  const originalDatabaseUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    resetInMemoryRateLimits();
    mockCookieGet.mockReset();
    mockCookieGet.mockReturnValue(undefined);
    delete process.env.DATABASE_URL;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalSessionSecret === undefined) {
      delete process.env.SESSION_SECRET;
    } else {
      process.env.SESSION_SECRET = originalSessionSecret;
    }
    if (originalAdminHash === undefined) {
      delete process.env.ADMIN_PASSWORD_HASH;
    } else {
      process.env.ADMIN_PASSWORD_HASH = originalAdminHash;
    }
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it("validates batch lifecycle actions and caps emergency extension to 1-15 minutes", () => {
    expect(batchActionSchema.safeParse({ action: "open_lobby" }).success).toBe(true);
    expect(batchActionSchema.safeParse({ action: "start" }).success).toBe(true);
    expect(batchActionSchema.safeParse({ action: "end" }).success).toBe(true);
    expect(batchActionSchema.safeParse({ action: "extend", minutes: 2 }).success).toBe(true);
    expect(batchActionSchema.safeParse({ action: "extend", minutes: 15 }).success).toBe(true);
    expect(batchActionSchema.safeParse({ action: "extend", minutes: 0 }).success).toBe(false);
    expect(batchActionSchema.safeParse({ action: "extend", minutes: 60 }).success).toBe(false);
    expect(batchActionSchema.safeParse({ action: "reset" }).success).toBe(false);
  });

  it("validates batch creation, bulk participants, participant actions, and login schemas", () => {
    const parsedBatch = createBatchSchema.parse({
      title: "Batch 1",
      subtitle: "Intern Selection",
    });
    expect(parsedBatch.durationSeconds).toBe(1500);
    expect(parsedBatch.questionBankPreset).toBe("intern_4stage_rs_v3");
    expect(
      createBatchSchema.parse({
        title: "3-Stage Batch",
        questionBankPreset: "intern_fullstack_ai_v2",
      }).questionBankPreset
    ).toBe("intern_fullstack_ai_v2");
    expect(
      createBatchSchema.parse({
        title: "Legacy Batch",
        questionBankPreset: "legacy_clinic_v1",
        durationSeconds: 900,
      }).questionBankPreset
    ).toBe("legacy_clinic_v1");
    expect(createBatchSchema.safeParse({ title: "" }).success).toBe(false);

    expect(
      bulkParticipantsSchema.safeParse({
        csvText: "name,email,affiliation\nAdi,adi@example.com,Lab",
      }).success
    ).toBe(true);
    expect(bulkParticipantsSchema.safeParse({}).success).toBe(false);

    expect(
      participantActionSchema.safeParse({ action: "reset_device_lock" }).success
    ).toBe(true);
    expect(
      participantActionSchema.safeParse({ action: "freeze", reason: "Zoom violation" }).success
    ).toBe(true);
    expect(
      participantActionSchema.safeParse({ action: "delete" }).success
    ).toBe(false);

    expect(adminLoginSchema.safeParse({ password: "secret" }).success).toBe(true);
    expect(adminLoginSchema.safeParse({ password: "" }).success).toBe(false);
  });

  it("restricts Stage 2/3 edits to parameterized template overrides while allowing Stage 1 options", () => {
    expect(
      questionUpdateSchema.safeParse({
        id: 1,
        title: "Updated",
        isActive: true,
        points: 5,
      }).success
    ).toBe(true);
    expect(questionUpdateSchema.safeParse({ id: 1, points: -5 }).success).toBe(false);
    expect(questionUpdateSchema.safeParse({ id: 1, points: 0 }).success).toBe(false);

    // Rejects arbitrary Stage 2 SQL dataset / Stage 3 hidden test tampering
    expect(
      questionUpdateSchema.safeParse({
        id: 6,
        datasetSchemaSql: "CREATE TABLE hacked(id INT);",
      }).success
    ).toBe(false);
    expect(
      questionUpdateSchema.safeParse({
        id: 8,
        hiddenTests: [],
      }).success
    ).toBe(false);

    expect(
      questionCreateStage1Schema.safeParse({
        stage: 1,
        language: "javascript",
        title: "Custom Bug Spot (4 options)",
        promptTemplate: "Find the bug",
        codeTemplate: "const x = 1;",
        points: 5,
        options: [
          { id: "A", labelTemplate: "Opt A" },
          { id: "B", labelTemplate: "Opt B" },
          { id: "C", labelTemplate: "Opt C" },
          { id: "D", labelTemplate: "Opt D" },
        ],
        variantPool: [{ params: { N: 1 }, answerOption: "A" }],
      }).success
    ).toBe(true);

    expect(
      questionCreateStage1Schema.safeParse({
        stage: 1,
        language: "javascript",
        title: "Custom Bug Spot (6 options)",
        promptTemplate: "Find the bug",
        codeTemplate: "const x = 1;",
        points: 5,
        options: [
          { id: "A", labelTemplate: "Opt A" },
          { id: "B", labelTemplate: "Opt B" },
          { id: "C", labelTemplate: "Opt C" },
          { id: "D", labelTemplate: "Opt D" },
          { id: "E", labelTemplate: "Opt E" },
          { id: "F", labelTemplate: "Opt F" },
        ],
        variantPool: [{ params: { N: 1 }, answerOption: "F" }],
      }).success
    ).toBe(true);

    // Rejects 5 options or answerOption outside option set
    expect(
      questionCreateStage1Schema.safeParse({
        stage: 1,
        language: "javascript",
        title: "Invalid 5 options",
        promptTemplate: "Find the bug",
        codeTemplate: "const x = 1;",
        options: [
          { id: "A", labelTemplate: "A" },
          { id: "B", labelTemplate: "B" },
          { id: "C", labelTemplate: "C" },
          { id: "D", labelTemplate: "D" },
          { id: "E", labelTemplate: "E" },
        ],
        variantPool: [{ params: { N: 1 }, answerOption: "A" }],
      }).success
    ).toBe(false);

    expect(
      questionCreateStage1Schema.safeParse({
        stage: 1,
        language: "javascript",
        title: "Out of range answer",
        promptTemplate: "Find the bug",
        codeTemplate: "const x = 1;",
        options: [
          { id: "A", labelTemplate: "A" },
          { id: "B", labelTemplate: "B" },
          { id: "C", labelTemplate: "C" },
          { id: "D", labelTemplate: "D" },
        ],
        variantPool: [{ params: { N: 1 }, answerOption: "E" }],
      }).success
    ).toBe(false);

    expect(
      questionCreateStage1Schema.safeParse({
        stage: 0,
        language: "general",
        pillar: "hospital_pdp",
        title: "Custom Hospital UU PDP Question",
        promptTemplate: "Scenario question",
        codeTemplate: "",
        points: 5,
        options: [
          { id: "A", labelTemplate: "Opt A" },
          { id: "B", labelTemplate: "Opt B" },
          { id: "C", labelTemplate: "Opt C" },
          { id: "D", labelTemplate: "Opt D" },
          { id: "E", labelTemplate: "Opt E" },
          { id: "F", labelTemplate: "Opt F" },
        ],
        variantPool: [{ params: { CTX: "RME" }, answerOption: "A" }],
      }).success
    ).toBe(true);

    // Rejects creating Stage 2/3 questions via POST
    expect(
      questionCreateStage1Schema.safeParse({
        stage: 2,
        language: "javascript",
        title: "Forbidden Stage 2",
        promptTemplate: "SQL",
        codeTemplate: "SELECT 1",
        options: [
          { id: "A", labelTemplate: "A" },
          { id: "B", labelTemplate: "B" },
          { id: "C", labelTemplate: "C" },
          { id: "D", labelTemplate: "D" },
        ],
        variantPool: [{ params: { N: 1 }, answerOption: "A" }],
      }).success
    ).toBe(false);
  });

  it("enforces deterministic batch lifecycle state transitions and timestamps", () => {
    const now = new Date("2026-12-03T10:00:00.000Z");
    const draftBatch = {
      status: "draft" as const,
      durationSeconds: 900,
      knowledgeDurationSeconds: 0,
      startedAt: null,
      endsAt: null,
      title: "Batch 1",
      subtitle: "",
    };

    const fourStageStart = resolveBatchTransition(
      {
        ...draftBatch,
        status: "lobby",
        knowledgeDurationSeconds: 600,
        durationSeconds: 1500,
      },
      { action: "start" },
      now
    );
    expect(fourStageStart.ok).toBe(true);
    if (fourStageStart.ok) {
      expect(fourStageStart.patch.endsAt?.toISOString()).toBe(
        "2026-12-03T10:35:00.000Z"
      );
    }

    const toLobby = resolveBatchTransition(draftBatch, { action: "open_lobby" }, now);
    expect(toLobby.ok).toBe(true);
    if (toLobby.ok) {
      expect(toLobby.patch.status).toBe("lobby");
    }

    const toRunning = resolveBatchTransition(
      { ...draftBatch, status: "lobby" },
      { action: "start" },
      now
    );
    expect(toRunning.ok).toBe(true);
    if (toRunning.ok) {
      expect(toRunning.patch.status).toBe("running");
      expect(toRunning.patch.startedAt?.toISOString()).toBe("2026-12-03T10:00:00.000Z");
      expect(toRunning.patch.endsAt?.toISOString()).toBe("2026-12-03T10:15:00.000Z");
    }

    const extended = resolveBatchTransition(
      {
        ...draftBatch,
        status: "running",
        startedAt: now,
        endsAt: new Date("2026-12-03T10:15:00.000Z"),
      },
      { action: "extend", minutes: 2 },
      new Date("2026-12-03T10:05:00.000Z")
    );
    expect(extended.ok).toBe(true);
    if (extended.ok) {
      expect(extended.patch.endsAt?.toISOString()).toBe("2026-12-03T10:17:00.000Z");
      expect(extended.patch.durationSeconds).toBe(1020);
    }

    const ended = resolveBatchTransition(
      {
        ...draftBatch,
        status: "running",
        startedAt: now,
        endsAt: new Date("2026-12-03T10:15:00.000Z"),
      },
      { action: "end" },
      new Date("2026-12-03T10:12:00.000Z")
    );
    expect(ended.ok).toBe(true);
    if (ended.ok) {
      expect(ended.patch.status).toBe("ended");
      expect(ended.patch.endsAt?.toISOString()).toBe("2026-12-03T10:12:00.000Z");
    }

    const invalidRestart = resolveBatchTransition(
      { ...draftBatch, status: "ended" },
      { action: "start" },
      now
    );
    expect(invalidRestart.ok).toBe(false);

    const invalidExtend = resolveBatchTransition(draftBatch, { action: "extend", minutes: 2 }, now);
    expect(invalidExtend.ok).toBe(false);
  });

  it("applies safe seed parameter overrides on Stage 2/3 while preserving grading config", () => {
    const defaults = getDefaultBatchQuestions();
    const stage3Question = defaults.find((q) => q.stage === 3)!;
    const originalConfig = structuredClone(stage3Question.config);

    const safeResult = applySafeVariantParams(originalConfig, [{ DEFAULT_DISCOUNT: 15 }]);
    expect(safeResult.ok).toBe(true);
    if (safeResult.ok && safeResult.config.stage === 3) {
      expect(safeResult.config.variantPool[0]?.params.DEFAULT_DISCOUNT).toBe(15);
      expect(safeResult.config.variantPool[0]?.hiddenTests).toEqual(
        stage3Question.config.stage === 3 ? stage3Question.config.variantPool[0]?.hiddenTests : []
      );
    }

    const unknownKeyResult = applySafeVariantParams(originalConfig, [{ UNKNOWN_KEY: 999 }]);
    expect(unknownKeyResult.ok).toBe(false);

    const wrongTypeResult = applySafeVariantParams(originalConfig, [{ DEFAULT_DISCOUNT: "not-a-number" }]);
    expect(wrongTypeResult.ok).toBe(false);
  });

  it("validates Stage 2 variantParams overrides, rejects length mismatches and SQL quotes, and syncs referenceSql", () => {
    const defaults = getDefaultBatchQuestions();
    const stage2Q1 = defaults.find((q) => q.stage === 2 && q.orderIndex === 1)!;
    const stage2Q2 = defaults.find((q) => q.stage === 2 && q.orderIndex === 2)!;
    const stage2Q3 = defaults.find((q) => q.stage === 2 && q.orderIndex === 3)!;

    // 1. Valid Stage 2 parameter overrides propagate identically to client prompt & server referenceSql
    const updatedQ2 = applySafeVariantParams(stage2Q2.config, [
      { CUTOFF_DATE: "2026-10-20", MIN_VISITS: 4 },
      { CUTOFF_DATE: "2026-10-20", MIN_VISITS: 4 },
      { CUTOFF_DATE: "2026-10-20", MIN_VISITS: 4 },
    ]);
    expect(updatedQ2.ok).toBe(true);
    if (updatedQ2.ok && updatedQ2.config.stage === 2) {
      const stored = {
        id: 6,
        stage: 2,
        orderIndex: 2,
        type: stage2Q2.type,
        title: stage2Q2.title,
        promptTemplate: stage2Q2.promptTemplate,
        codeTemplate: stage2Q2.codeTemplate,
        points: stage2Q2.points,
        configJson: updatedQ2.config,
      };
      const client = materializeQuestionForClient(stored, 12345);
      const server = materializeQuestionForServer(stored, 12345);
      expect(client.prompt).toContain("2026-10-20");
      expect(client.prompt).toContain("minimal 4");
      expect(server.referenceSql).toContain("visit_date >= '2026-10-20'");
      expect(server.referenceSql).toContain("HAVING COUNT(*) >= 4");
    }

    // 2. Rejects variantParams longer than variantPool (no silent truncation)
    const tooManyVariants = applySafeVariantParams(stage2Q2.config, [
      { MIN_VISITS: 2 },
      { MIN_VISITS: 2 },
      { MIN_VISITS: 2 },
      { MIN_VISITS: 2 },
    ]);
    expect(tooManyVariants.ok).toBe(false);

    // 3. Rejects SQL quotes / injection payloads & invalid calendar dates on Stage 2
    expect(
      applySafeVariantParams(stage2Q1.config, [
        { CITY: "Cirebon' OR '1'='1" },
      ]).ok
    ).toBe(false);
    expect(
      applySafeVariantParams(stage2Q3.config, [
        { TARGET_SEVERITY: "severe' OR '1'='1" },
      ]).ok
    ).toBe(false);
    expect(
      applySafeVariantParams(stage2Q2.config, [
        { CUTOFF_DATE: "2026-10-01' OR 1=1--" },
      ]).ok
    ).toBe(false);
    expect(
      applySafeVariantParams(stage2Q2.config, [
        { CUTOFF_DATE: "2026-02-31" },
      ]).ok
    ).toBe(false);
    expect(
      applySafeVariantParams(stage2Q3.config, [
        { MIN_FEE: -100 },
      ]).ok
    ).toBe(false);

    // 4. Rejects Stage 2 param keys that are not parameterized in referenceSqlTemplate
    const unparameterizedStage2 = structuredClone(stage2Q2.config);
    if (unparameterizedStage2.stage === 2) {
      unparameterizedStage2.variantPool[0]!.referenceSqlTemplate =
        "SELECT department, 1 AS total_visits, 0 AS total_revenue FROM doctors";
      expect(
        applySafeVariantParams(unparameterizedStage2, [{ CUTOFF_DATE: "2026-10-05" }]).ok
      ).toBe(false);
    }
  });

  it("proportionally rescales Stage 3 debuggingPoints and defensePoints when points change", () => {
    const defaults = getDefaultBatchQuestions();
    const stage3Question = defaults.find((q) => q.stage === 3)!;
    if (stage3Question.config.stage !== 3) {
      throw new Error("Expected Stage 3 config");
    }

    const scaledUp = rescaleStage3Points(stage3Question.config, 35);
    expect(scaledUp.debuggingPoints).toBe(25);
    expect(scaledUp.defensePoints).toBe(10);
    expect(scaledUp.debuggingPoints + scaledUp.defensePoints).toBe(35);

    const scaledOdd = rescaleStage3Points(stage3Question.config, 17.5);
    expect(scaledOdd.debuggingPoints).toBe(12.5);
    expect(scaledOdd.defensePoints).toBe(5);
    expect(scaledOdd.debuggingPoints + scaledOdd.defensePoints).toBe(17.5);

    const scaledFractional = rescaleStage3Points(stage3Question.config, 7);
    expect(scaledFractional.debuggingPoints).toBe(5);
    expect(scaledFractional.defensePoints).toBe(2);
    expect(
      Number((scaledFractional.debuggingPoints + scaledFractional.defensePoints).toFixed(2))
    ).toBe(7);
  });

  it("returns 401 with no-store on all protected admin routes when unauthenticated", async () => {
    process.env.SESSION_SECRET = "test-secret-minimum-32-characters-long!!";

    const batchesRoute = await import("@/app/api/admin/batches/route");
    const batchIdRoute = await import("@/app/api/admin/batches/[id]/route");
    const participantsRoute = await import("@/app/api/admin/batches/[id]/participants/route");
    const questionsRoute = await import("@/app/api/admin/batches/[id]/questions/route");
    const liveRoute = await import("@/app/api/admin/batches/[id]/live/route");
    const resultsRoute = await import("@/app/api/admin/batches/[id]/results/route");
    const participantActionRoute = await import("@/app/api/admin/participants/[id]/action/route");
    const participantReplayRoute = await import("@/app/api/admin/participants/[id]/replay/route");

    const ctx = { params: Promise.resolve({ id: "1" }) };
    const responses = await Promise.all([
      batchesRoute.GET(),
      batchesRoute.POST(new Request("http://localhost/api/admin/batches", { method: "POST", body: "{}" })),
      batchIdRoute.PATCH(new Request("http://localhost/api/admin/batches/1", { method: "PATCH", body: "{}" }), ctx),
      participantsRoute.GET(new Request("http://localhost/api/admin/batches/1/participants"), ctx),
      participantsRoute.POST(new Request("http://localhost/api/admin/batches/1/participants", { method: "POST", body: "{}" }), ctx),
      questionsRoute.GET(new Request("http://localhost/api/admin/batches/1/questions"), ctx),
      questionsRoute.PATCH(new Request("http://localhost/api/admin/batches/1/questions", { method: "PATCH", body: "{}" }), ctx),
      questionsRoute.POST(new Request("http://localhost/api/admin/batches/1/questions", { method: "POST", body: "{}" }), ctx),
      liveRoute.GET(new Request("http://localhost/api/admin/batches/1/live"), ctx),
      resultsRoute.GET(new Request("http://localhost/api/admin/batches/1/results"), ctx),
      participantActionRoute.POST(new Request("http://localhost/api/admin/participants/1/action", { method: "POST", body: "{}" }), ctx),
      participantReplayRoute.GET(new Request("http://localhost/api/admin/participants/1/replay"), ctx),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store, max-age=0");
    }

    expect(batchesRoute.dynamic).toBe("force-dynamic");
    expect(batchIdRoute.dynamic).toBe("force-dynamic");
    expect(participantsRoute.dynamic).toBe("force-dynamic");
    expect(questionsRoute.dynamic).toBe("force-dynamic");
    expect(liveRoute.dynamic).toBe("force-dynamic");
    expect(resultsRoute.dynamic).toBe("force-dynamic");
    expect(participantActionRoute.dynamic).toBe("force-dynamic");
    expect(participantReplayRoute.dynamic).toBe("force-dynamic");
  });

  it("rate-limits /api/admin/login, sets HTTP-only cookie on success, and masks errors on /api/health", async () => {
    process.env.SESSION_SECRET = "test-secret-minimum-32-characters-long!!";
    process.env.ADMIN_PASSWORD_HASH = bcrypt.hashSync("proctor-pass-2026", 4);

    const loginRoute = await import("@/app/api/admin/login/route");
    const logoutRoute = await import("@/app/api/admin/logout/route");
    const healthRoute = await import("@/app/api/health/route");

    expect(loginRoute.dynamic).toBe("force-dynamic");
    expect(logoutRoute.dynamic).toBe("force-dynamic");
    expect(healthRoute.dynamic).toBe("force-dynamic");

    const okRes = await loginRoute.POST(
      new Request("http://localhost/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.1" },
        body: JSON.stringify({ password: "proctor-pass-2026" }),
      })
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toBe("no-store, max-age=0");
    expect(okRes.headers.get("set-cookie")).toContain("trial_admin=");

    for (let i = 0; i < 9; i += 1) {
      const badRes = await loginRoute.POST(
        new Request("http://localhost/api/admin/login", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.1" },
          body: JSON.stringify({ password: "wrong" }),
        })
      );
      expect(badRes.status).toBe(401);
    }

    const rateLimitedRes = await loginRoute.POST(
      new Request("http://localhost/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.1" },
        body: JSON.stringify({ password: "proctor-pass-2026" }),
      })
    );
    expect(rateLimitedRes.status).toBe(429);

    const logoutRes = await logoutRoute.POST();
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("cache-control")).toBe("no-store, max-age=0");

    // Health check with no DATABASE_URL must return 503 safely without leaking env var names or stack traces
    const healthRes = await healthRoute.GET();
    expect(healthRes.status).toBe(503);
    expect(healthRes.headers.get("cache-control")).toBe("no-store, max-age=0");
    const healthJson = await healthRes.json();
    expect(healthJson.ok).toBe(false);
    expect(JSON.stringify(healthJson)).not.toContain("DATABASE_URL");
    expect(JSON.stringify(healthJson)).not.toContain("Error:");
  });

  it("extracts client IP safely: prefers cf-connecting-ip / x-real-ip, then rightmost valid x-forwarded-for", () => {
    expect(
      getClientIp(
        new Request("http://localhost/api/join", {
          headers: {
            "cf-connecting-ip": "203.0.113.10",
            "x-real-ip": "198.51.100.20",
            "x-forwarded-for": "1.1.1.1, 2.2.2.2",
          },
        })
      )
    ).toBe("203.0.113.10");

    expect(
      getClientIp(
        new Request("http://localhost/api/join", {
          headers: {
            "x-real-ip": "198.51.100.20",
            "x-forwarded-for": "1.1.1.1, 2.2.2.2",
          },
        })
      )
    ).toBe("198.51.100.20");

    expect(
      getClientIp(
        new Request("http://localhost/api/join", {
          headers: {
            "x-forwarded-for": "9.9.9.9, spoofed-entry, 203.0.113.55, invalid",
          },
        })
      )
    ).toBe("203.0.113.55");

    expect(
      getClientIp(
        new Request("http://localhost/api/join", {
          headers: {
            "x-forwarded-for": "2001:db8::1, 2001:db8::2",
          },
        })
      )
    ).toBe("2001:db8::2");

    expect(
      getClientIp(
        new Request("http://localhost/api/join", {
          headers: {
            "x-forwarded-for": "not-an-ip",
          },
        })
      )
    ).toBe("unknown");

    expect(getClientIp(new Request("http://localhost/api/join"))).toBe("unknown");
  });
});
