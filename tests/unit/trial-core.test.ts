// tests/unit/trial-core.test.ts
import { describe, it, expect } from "vitest";
import {
  getDefaultBatchQuestions,
  getQuestionBankByPreset,
  type Stage1QuestionConfig,
  type Stage3QuestionConfig,
} from "@/lib/seed/default-questions";
import {
  materializeQuestionForClient,
  materializeQuestionForServer,
  orderStageQuestionsForCandidate,
} from "@/lib/trial/variants";
import {
  calculateIntegrityDeduction,
  computeTrustScore,
  getIntegrityTier,
  detectBurstTyping,
} from "@/lib/trial/trust-score";
import { rankParticipants } from "@/lib/trial/ranking";

describe("variants, trust score, and ranking", () => {
  it("never leaks answer keys, reference SQL, or hidden tests into client payloads", () => {
    const seeded = getDefaultBatchQuestions();
    for (const q of seeded) {
      const client = materializeQuestionForClient({ ...q, id: q.orderIndex }, 123456);
      const serialized = JSON.stringify(client);
      expect(serialized).not.toContain("referenceSql");
      expect(serialized).not.toContain("hiddenTests");
      expect(serialized).not.toContain("correctAnswer");
      expect(serialized).not.toContain("answerOption");
      expect(serialized).not.toContain("defenseCorrectAnswer");
      expect(serialized).not.toContain("defenseAnswerOption");
      expect(serialized).not.toMatch(/\{\{[A-Z0-9_]+\}\}/);

      const server = materializeQuestionForServer({ ...q, id: q.orderIndex }, 123456);
      expect(server.points).toBe(q.points);
      expect(server.stage).toBe(q.stage);
    }
  });

  it("shuffles Stage 1 and Stage 3 Defense options deterministically while keeping server keys consistent", () => {
    const seeded = getDefaultBatchQuestions();
    const s1 = seeded.find((q) => q.stage === 1 && q.orderIndex === 1)!;
    const s3 = seeded.find((q) => q.stage === 3 && q.orderIndex === 1)!;

    // Identical seed produces identical client & server outputs
    const c1a = materializeQuestionForClient({ ...s1, id: 10 }, 424242);
    const c1b = materializeQuestionForClient({ ...s1, id: 10 }, 424242);
    const sv1a = materializeQuestionForServer({ ...s1, id: 10 }, 424242);
    expect(c1a).toEqual(c1b);

    if (c1a.stage !== 1) throw new Error("Expected Stage 1 client payload");
    expect(c1a.options).toHaveLength(6);
    const matchedOpt1 = c1a.options.find((o) => o.id === sv1a.correctAnswer);
    expect(matchedOpt1).toBeDefined();
    expect(matchedOpt1!.label).toContain("prepared statement");

    // Across multiple seeds, Stage 1 and Stage 3 Defense letters vary across A-F (including E/F)
    const s1Letters = new Set<string>();
    const s3DefenseLetters = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const sv1 = materializeQuestionForServer({ ...s1, id: 10 }, seed);
      if (sv1.correctAnswer) s1Letters.add(sv1.correctAnswer);

      const cl3 = materializeQuestionForClient({ ...s3, id: 20 }, seed);
      const sv3 = materializeQuestionForServer({ ...s3, id: 20 }, seed);
      if (cl3.stage !== 3) throw new Error("Expected Stage 3 client payload");
      expect(cl3.defenseOptions).toHaveLength(6);
      const matchedDef = cl3.defenseOptions.find((o) => o.id === sv3.defenseCorrectAnswer);
      expect(matchedDef).toBeDefined();
      expect(matchedDef!.label).toContain("falsy");
      if (sv3.defenseCorrectAnswer) s3DefenseLetters.add(sv3.defenseCorrectAnswer);
    }
    expect(s1Letters.size).toBeGreaterThan(2);
    expect(s3DefenseLetters.size).toBeGreaterThan(2);
    expect(s1Letters.has("E") || s1Letters.has("F")).toBe(true);

    // Legacy 4-choice bank continues shuffling cleanly within A-D
    const legacyS1 = getQuestionBankByPreset("legacy_clinic_v1").find((q) => q.stage === 1)!;
    const legacySv = materializeQuestionForServer({ ...legacyS1, id: 99 }, 42);
    expect(legacySv.correctAnswer).toMatch(/^[ABCD]$/);
  });

  it("exposes all ServerQuestionSpec fields and supports DB configJson row shape", () => {
    const seeded = getDefaultBatchQuestions();
    const q1 = seeded.find((q) => q.stage === 1)!;
    const q2 = seeded.find((q) => q.stage === 2)!;
    const q3 = seeded.find((q) => q.stage === 3)!;

    // DB QuestionRow shape uses configJson instead of config
    const dbRowQ2 = {
      id: 99,
      stage: q2.stage,
      orderIndex: q2.orderIndex,
      type: q2.type,
      title: q2.title,
      promptTemplate: q2.promptTemplate,
      codeTemplate: q2.codeTemplate,
      points: q2.points,
      configJson: q2.config,
    };

    const s1Spec = materializeQuestionForServer({ ...q1, id: 1 }, 777);
    expect(s1Spec.correctAnswer).toMatch(/^[ABCDEF]$/);
    expect((q1.config as Stage1QuestionConfig).options).toHaveLength(6);

    const s2Spec = materializeQuestionForServer(dbRowQ2, 777);
    expect(s2Spec.referenceSql).toContain("SELECT");
    expect(s2Spec.datasetSql).toContain("CREATE TABLE patients");
    expect(s2Spec.expectedColumns).toEqual(["mrn", "full_name", "birth_year"]);
    expect(s2Spec.orderMatters).toBe(true);

    const s3Spec = materializeQuestionForServer({ ...q3, id: 3 }, 777);
    expect(s3Spec.entryFunctionName).toBe((q3.config as Stage3QuestionConfig).entryFunctionName);
    expect(s3Spec.hiddenTests?.length).toBeGreaterThan(0);
    expect(s3Spec.defenseCorrectAnswer).toMatch(/^[ABCDEF]$/);
    expect(s3Spec.points).toBe(17.5);
  });

  it("applies exact Zoom-safe trust score deductions and burst detection", () => {
    expect(calculateIntegrityDeduction("window_blur", 1800)).toEqual({ deduction: 2, severity: "low" });
    expect(calculateIntegrityDeduction("window_blur", 6500)).toEqual({ deduction: 12, severity: "medium" });
    expect(calculateIntegrityDeduction("tab_switch", 14000)).toEqual({ deduction: 25, severity: "high" });
    expect(calculateIntegrityDeduction("fullscreen_exit", 5000)).toEqual({ deduction: 5, severity: "low" });
    expect(calculateIntegrityDeduction("fullscreen_exit", 5001)).toEqual({ deduction: 15, severity: "medium" });
    expect(calculateIntegrityDeduction("drop_attempt")).toEqual({ deduction: 15, severity: "medium" });
    expect(calculateIntegrityDeduction("copy_attempt")).toEqual({ deduction: 5, severity: "low" });
    expect(calculateIntegrityDeduction("context_menu")).toEqual({ deduction: 5, severity: "low" });
    expect(calculateIntegrityDeduction("devtools_or_shortcut")).toEqual({ deduction: 20, severity: "high" });
    expect(calculateIntegrityDeduction("canary_triggered", 0)).toEqual({ deduction: 40, severity: "critical" });
    expect(calculateIntegrityDeduction("burst_typing_anomaly")).toEqual({ deduction: 20, severity: "high" });

    expect(
      computeTrustScore([{ eventType: "window_blur", durationMs: 1500 }, { eventType: "paste_attempt" }])
    ).toBe(83);
    expect(
      computeTrustScore([
        { eventType: "canary_triggered" },
        { eventType: "canary_triggered" },
        { eventType: "canary_triggered" },
      ])
    ).toBe(0);

    expect(getIntegrityTier(85, false)).toBe("Clean");
    expect(getIntegrityTier(84, false)).toBe("Review");
    expect(getIntegrityTier(60, false)).toBe("Review");
    expect(getIntegrityTier(59, false)).toBe("Flagged");
    expect(getIntegrityTier(100, true)).toBe("Disqualified");

    expect(detectBurstTyping(65, 1200, 18000)).toBe(true);
    expect(detectBurstTyping(60, 1200, 18000)).toBe(false);
    expect(detectBurstTyping(65, 2000, 18000)).toBe(false);
    expect(detectBurstTyping(65, 1200, 15000)).toBe(false);
    expect(detectBurstTyping(25, 1200, 18000)).toBe(false);
  });

  it("ranks non-disqualified first, then technicalScore DESC, completionSeconds ASC, trustScore DESC", () => {
    const input = [
      { id: 1, name: "A", technicalScore: 90, completionSeconds: 800, trustScore: 100, isFrozen: true },
      { id: 2, name: "B", technicalScore: 85, completionSeconds: 700, trustScore: 90, isFrozen: false },
      { id: 3, name: "C", technicalScore: 85, completionSeconds: 600, trustScore: 85, isFrozen: false },
      { id: 4, name: "D", technicalScore: 85, completionSeconds: 600, trustScore: 98, isFrozen: false },
    ];
    const ranked = rankParticipants(input);
    expect(ranked.map((r) => r.name)).toEqual(["D", "C", "B", "A"]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    expect(ranked.map((r) => r.integrityTier)).toEqual(["Clean", "Clean", "Clean", "Disqualified"]);
    // Original array is not mutated
    expect(input.map((r) => r.name)).toEqual(["A", "B", "C", "D"]);
  });

  it("places incomplete (null completionSeconds) after completed peers at equal technicalScore", () => {
    const ranked = rankParticipants([
      { id: 2, name: "Unfinished", technicalScore: 50, completionSeconds: null, trustScore: 100, isFrozen: false },
      { id: 1, name: "Finished", technicalScore: 50, completionSeconds: 890, trustScore: 80, isFrozen: false },
    ]);
    expect(ranked.map((r) => r.name)).toEqual(["Finished", "Unfinished"]);
  });

  it("deterministically shuffles Stage 0 question order per variantSeed and ranks 4-stage batches 70% Technical + 30% Knowledge", () => {
    const seeded = getDefaultBatchQuestions();
    const s0Rows = seeded
      .filter((q) => q.stage === 0)
      .map((q, idx) => ({ id: idx + 1, stage: q.stage, orderIndex: q.orderIndex }));
    const s1Rows = seeded
      .filter((q) => q.stage === 1)
      .map((q, idx) => ({ id: 100 + idx, stage: q.stage, orderIndex: q.orderIndex }));

    const orderA1 = orderStageQuestionsForCandidate(s0Rows, 10101);
    const orderA2 = orderStageQuestionsForCandidate(s0Rows, 10101);
    const orderB = orderStageQuestionsForCandidate(s0Rows, 90909);
    expect(orderA1.map((q) => q.id)).toEqual(orderA2.map((q) => q.id));
    expect(orderA1.map((q) => q.id)).not.toEqual(orderB.map((q) => q.id));
    expect(orderStageQuestionsForCandidate(s1Rows, 10101).map((q) => q.id)).toEqual(
      s1Rows.map((q) => q.id)
    );

    const ranked = rankParticipants(
      [
        {
          id: 1,
          name: "Balanced",
          technicalScore: 90,
          knowledgeScore: 100,
          completionSeconds: 900,
          trustScore: 100,
          isFrozen: false,
        },
        {
          id: 2,
          name: "TechOnly",
          technicalScore: 95,
          knowledgeScore: 40,
          completionSeconds: 900,
          trustScore: 100,
          isFrozen: false,
        },
      ],
      { hasKnowledgeStage: true }
    );
    expect(ranked[0]?.name).toBe("Balanced");
    expect(ranked[0]?.finalScore).toBe(93); // 0.7*90 + 0.3*100
    expect(ranked[1]?.finalScore).toBe(78.5); // 0.7*95 + 0.3*40
  });

  it("breaks ties by trustScore DESC and id ASC when multiple peers have null completionSeconds", () => {
    const ranked = rankParticipants([
      { id: 30, name: "LowTrust", technicalScore: 50, completionSeconds: null, trustScore: 70, isFrozen: false },
      { id: 20, name: "HighTrustId20", technicalScore: 50, completionSeconds: null, trustScore: 95, isFrozen: false },
      { id: 10, name: "HighTrustId10", technicalScore: 50, completionSeconds: null, trustScore: 95, isFrozen: false },
    ]);
    expect(ranked.map((r) => r.name)).toEqual(["HighTrustId10", "HighTrustId20", "LowTrust"]);
  });
});
