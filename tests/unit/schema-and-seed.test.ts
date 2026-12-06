// tests/unit/schema-and-seed.test.ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  getDefaultBatchQuestions,
  getQuestionBankByPreset,
} from "@/lib/seed/default-questions";
import { POOL_CONFIG, getDb, getPool, parseMysqlPoolOptions } from "@/db/index";
import {
  batches,
  participants,
  questions,
  submissions,
  integrityEvents,
  codeReplayChunks,
  rateLimits,
} from "@/db/schema";
import { checkRateLimit, resetInMemoryRateLimits } from "@/lib/rate-limit";

describe("schema and seeded question bank", () => {
  const originalDbUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    delete process.env.DATABASE_URL;
    resetInMemoryRateLimits();
  });

  afterEach(() => {
    if (originalDbUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDbUrl;
    }
  });

  it("enforces Hostinger-safe MySQL pool config and core tables", () => {
    expect(POOL_CONFIG.connectionLimit).toBe(5);
    expect(POOL_CONFIG.waitForConnections).toBe(true);
    expect(POOL_CONFIG.queueLimit).toBe(100);
    expect(batches).toBeDefined();
    expect(participants).toBeDefined();
    expect(questions).toBeDefined();
    expect(submissions).toBeDefined();
    expect(integrityEvents).toBeDefined();
    expect(codeReplayChunks).toBeDefined();
    expect(rateLimits).toBeDefined();

    // Pre-flight Ruling 1: double columns & additive 4-stage columns
    expect(batches.knowledgeDurationSeconds).toBeDefined();
    expect(questions.points.columnType).toBe("MySqlDouble");
    expect(participants.technicalScore.columnType).toBe("MySqlDouble");
    expect(participants.knowledgeScore.columnType).toBe("MySqlDouble");
    expect(participants.techStartedAt).toBeDefined();
    expect(participants.techEndsAt).toBeDefined();
    expect(participants.stage1Score.columnType).toBe("MySqlDouble");
    expect(participants.stage2Score.columnType).toBe("MySqlDouble");
    expect(participants.stage3Score.columnType).toBe("MySqlDouble");
    expect(submissions.scoreAwarded.columnType).toBe("MySqlDouble");
  });

  it("throws lazily when DATABASE_URL is missing at query time instead of module import", () => {
    expect(() => getPool()).toThrow(/DATABASE_URL/);
    expect(() => getDb()).toThrow(/DATABASE_URL/);
  });

  it("seeds 32 questions (20 Stage 0 Knowledge + 12 Technical, 6 choices A-F) by default, and preserves v2 & legacy presets", () => {
    const seeded = getDefaultBatchQuestions();
    const s0 = seeded.filter((q) => q.stage === 0);
    const s1 = seeded.filter((q) => q.stage === 1);
    const s2 = seeded.filter((q) => q.stage === 2);
    const s3 = seeded.filter((q) => q.stage === 3);

    expect(seeded).toHaveLength(32);
    expect(s0).toHaveLength(20);
    expect(s1).toHaveLength(7);
    expect(s2).toHaveLength(3);
    expect(s3).toHaveLength(2);
    expect(s0.reduce((sum, q) => sum + q.points, 0)).toBe(100);
    expect(s1.reduce((sum, q) => sum + q.points, 0)).toBe(35);
    expect(s2.reduce((sum, q) => sum + q.points, 0)).toBe(30);
    expect(s3.reduce((sum, q) => sum + q.points, 0)).toBe(35);
    expect(
      s0.every(
        (q) =>
          q.config.stage === 0 &&
          q.config.language === "general" &&
          q.config.options.length === 6 &&
          Boolean(q.config.pillar)
      )
    ).toBe(true);
    const pillars = new Set(
      s0.map((q) => (q.config.stage === 0 ? q.config.pillar : ""))
    );
    expect(pillars).toEqual(
      new Set(["environment", "tech_stack", "mobile", "safe_coding", "hospital_pdp"])
    );
    expect(s1.some((q) => q.config.language === "php")).toBe(true);
    expect(s1.some((q) => q.config.language === "html-css")).toBe(true);
    expect(
      s1.every((q) => q.config.stage === 1 && q.config.options.length === 6)
    ).toBe(true);
    expect(
      s3.every(
        (q) =>
          q.config.stage === 3 &&
          q.config.language === "javascript" &&
          Boolean(q.config.defenseQuestion) &&
          q.config.defenseOptions.length === 6
      )
    ).toBe(true);

    const v2 = getQuestionBankByPreset("intern_fullstack_ai_v2");
    expect(v2).toHaveLength(12);
    expect(v2.reduce((sum, q) => sum + q.points, 0)).toBe(100);

    const legacy = getQuestionBankByPreset("legacy_clinic_v1");
    expect(legacy).toHaveLength(9);
    expect(legacy.filter((q) => q.stage === 1)).toHaveLength(5);
    expect(legacy.filter((q) => q.stage === 2)).toHaveLength(2);
    expect(legacy.filter((q) => q.stage === 3)).toHaveLength(2);
    expect(legacy.reduce((sum, q) => sum + q.points, 0)).toBe(100);
    expect(
      legacy
        .filter((q) => q.stage === 1)
        .every((q) => q.config.stage === 1 && q.config.options.length === 4)
    ).toBe(true);
  });

  it("enforces rate limit window using in-memory fallback when DATABASE_URL is absent", async () => {
    const first = await checkRateLimit("join:127.0.0.1", 2, 10_000);
    const second = await checkRateLimit("join:127.0.0.1", 2, 10_000);
    const third = await checkRateLimit("join:127.0.0.1", 2, 10_000);

    expect(first).toEqual({ allowed: true, retryAfterSec: 0 });
    expect(second).toEqual({ allowed: true, retryAfterSec: 0 });
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSec).toBeGreaterThanOrEqual(1);
  });

  it("normalizes localhost (case-insensitive) to 127.0.0.1 in parseMysqlPoolOptions", () => {
    const lower = parseMysqlPoolOptions("mysql://trial_user:pass123@localhost:3306/the_trial");
    const mixed = parseMysqlPoolOptions("mysql://trial_user:pass123@LocalHost:3307/the_trial");
    const ipv4 = parseMysqlPoolOptions("mysql://trial_user:pass123@127.0.0.1:3306/the_trial");
    const remote = parseMysqlPoolOptions("mysql://trial_user:pass123@db.internal:3306/the_trial");

    expect(lower.host).toBe("127.0.0.1");
    expect(mixed.host).toBe("127.0.0.1");
    expect(mixed.port).toBe(3307);
    expect(ipv4.host).toBe("127.0.0.1");
    expect(remote.host).toBe("db.internal");
  });
});
