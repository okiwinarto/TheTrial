import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  batches,
  codeReplayChunks,
  integrityEvents,
  participants,
  questions,
  submissions,
  type BatchRow,
  type ParticipantRow,
  type QuestionRow,
  type SubmissionRow,
} from "@/db/schema";
import { hashToken } from "@/lib/auth/tokens";
import { invalidateBatchStatusCache } from "@/lib/cache/batch-status";
import { shutdownStage2WorkerPool } from "@/lib/grading/stage2-sql";
import { shutdownStage3WorkerPool } from "@/lib/grading/stage3-pool";
import { resetInMemoryRateLimits } from "@/lib/rate-limit";
import { getDefaultBatchQuestions } from "@/lib/seed/default-questions";
import {
  evaluateJoinEligibility,
  isWithinSubmitGraceWindow,
  capSubmittedAt,
  canAccessStage,
  getNextStage,
  computeKnowledgeEndsAt,
  computeTechnicalWindow,
  resolveParticipantActiveTimer,
  readLimitedSyncJson,
  SYNC_MAX_BYTES,
  SUBMIT_GRACE_WINDOW_MS,
} from "@/lib/arena/participant-guard";

interface MockDbState {
  batch: BatchRow;
  participant: ParticipantRow | null;
  questions: QuestionRow[];
  submissions: SubmissionRow[];
  integrityEvents: Array<{
    participantId: number;
    batchId: number;
    eventType: string;
    severity: string;
    durationMs: number;
    deduction: number;
    metadataJson: Record<string, unknown> | null;
  }>;
  replayChunks: Array<{
    participantId: number;
    questionId: number;
    seqIndex: number;
    eventsJson: unknown[];
  }>;
  participantUpdatePatches: Array<Record<string, unknown>>;
}

const mockState: { current: MockDbState | null } = { current: null };

vi.mock("@/db/migrate", () => ({
  ensureDatabaseReady: vi.fn(async () => undefined),
}));

vi.mock("@/db/index", () => ({
  getDb: () => {
    const state = mockState.current;
    if (!state) {
      throw new Error("Mock DB state not initialized");
    }

    const createSelectChain = (selectedCols?: Record<string, unknown>) => ({
      from: (table: unknown) => {
        const resolveRows = () => {
          if (table === batches) {
            return [state.batch];
          }
          if (table === participants) {
            return state.participant ? [state.participant] : [];
          }
          if (table === questions) {
            return state.questions;
          }
          if (table === submissions) {
            return state.submissions;
          }
          if (table === integrityEvents) {
            if (selectedCols && "totalDeduction" in selectedCols) {
              const total = state.integrityEvents.reduce(
                (acc, ev) => acc + ev.deduction,
                0
              );
              return [{ totalDeduction: total }];
            }
            return state.integrityEvents;
          }
          if (table === codeReplayChunks) {
            return state.replayChunks;
          }
          return [];
        };

        const chain = {
          where: () => chain,
          orderBy: () => chain,
          limit: async (n: number) => resolveRows().slice(0, n),
          then: (
            onFulfilled?: (value: unknown[]) => unknown,
            onRejected?: (reason: unknown) => unknown
          ) => Promise.resolve(resolveRows()).then(onFulfilled, onRejected),
        };
        return chain;
      },
    });

    const dbInstance = {
      select: (cols?: Record<string, unknown>) => createSelectChain(cols),
      insert: (table: unknown) => ({
        values: (rawValues: unknown) => {
          const rows = Array.isArray(rawValues) ? rawValues : [rawValues];
          const applyInsert = (
            onConflictMode: "upsertSub" | "dedupeReplay" | "none",
            updateSet?: Record<string, unknown>
          ) => {
            if (table === submissions) {
              for (const r of rows as Array<Partial<SubmissionRow> & { questionId: number; participantId: number; stage: number }>) {
                const existing = state.submissions.find(
                  (s) =>
                    s.participantId === r.participantId &&
                    s.questionId === r.questionId
                );
                if (!existing) {
                  state.submissions.push({
                    id: state.submissions.length + 1,
                    participantId: r.participantId,
                    questionId: r.questionId,
                    stage: r.stage,
                    answerPayloadJson: r.answerPayloadJson ?? {},
                    defenseAnswerJson: r.defenseAnswerJson ?? null,
                    isCorrect: r.isCorrect ?? false,
                    scoreAwarded: r.scoreAwarded ?? 0,
                    serverVerifiedAt: r.serverVerifiedAt ?? null,
                    submittedAt: r.submittedAt ?? new Date(),
                  });
                } else if (
                  onConflictMode === "upsertSub" &&
                  existing.serverVerifiedAt === null
                ) {
                  if (!updateSet || "answerPayloadJson" in updateSet) {
                    existing.answerPayloadJson =
                      r.answerPayloadJson ?? existing.answerPayloadJson;
                  }
                  if (
                    (!updateSet || "defenseAnswerJson" in updateSet) &&
                    r.defenseAnswerJson !== undefined
                  ) {
                    existing.defenseAnswerJson = r.defenseAnswerJson;
                  }
                  if (
                    (!updateSet || "serverVerifiedAt" in updateSet) &&
                    r.serverVerifiedAt !== undefined &&
                    r.serverVerifiedAt !== null
                  ) {
                    existing.isCorrect = r.isCorrect ?? existing.isCorrect;
                    existing.scoreAwarded = r.scoreAwarded ?? existing.scoreAwarded;
                    existing.serverVerifiedAt = r.serverVerifiedAt;
                  }
                  if ((!updateSet || "submittedAt" in updateSet) && r.submittedAt) {
                    existing.submittedAt = r.submittedAt;
                  }
                }
              }
            } else if (table === codeReplayChunks) {
              for (const r of rows as MockDbState["replayChunks"]) {
                const dup = state.replayChunks.some(
                  (c) =>
                    c.participantId === r.participantId &&
                    c.questionId === r.questionId &&
                    c.seqIndex === r.seqIndex
                );
                if (!dup || onConflictMode === "none") {
                  if (!dup) state.replayChunks.push(r);
                }
              }
            } else if (table === integrityEvents) {
              for (const r of rows as MockDbState["integrityEvents"]) {
                state.integrityEvents.push(r);
              }
            }
          };

          return {
            onDuplicateKeyUpdate: async (config?: { set?: Record<string, unknown> }) => {
              applyInsert(
                table === submissions ? "upsertSub" : "dedupeReplay",
                config?.set
              );
              return [{ affectedRows: rows.length }];
            },
            then: (
              onFulfilled?: (value: unknown[]) => unknown,
              onRejected?: (reason: unknown) => unknown
            ) => {
              applyInsert("none");
              return Promise.resolve([{ affectedRows: rows.length }]).then(
                onFulfilled,
                onRejected
              );
            },
          };
        },
      }),
      update: (table: unknown) => ({
        set: (patch: Partial<ParticipantRow>) => ({
          where: async () => {
            if (table === participants && state.participant) {
              if (
                patch.activeSessionHash !== undefined &&
                patch.activeSessionHash !== null &&
                state.participant.activeSessionHash !== null
              ) {
                return [{ affectedRows: 0 }];
              }
              if (
                patch.status === "submitted" &&
                (state.participant.status === "submitted" ||
                  state.participant.status === "frozen")
              ) {
                return [{ affectedRows: 0 }];
              }
              state.participantUpdatePatches.push({ ...patch });
              const resolvedPatch: Partial<ParticipantRow> = { ...patch };
              if (
                "trustScore" in resolvedPatch &&
                typeof resolvedPatch.trustScore !== "number"
              ) {
                const total = state.integrityEvents.reduce(
                  (acc, ev) => acc + ev.deduction,
                  0
                );
                resolvedPatch.trustScore = Math.max(0, Math.min(100, 100 - total));
              }
              Object.assign(state.participant, resolvedPatch);
              return [{ affectedRows: 1 }];
            }
            return [{ affectedRows: 0 }];
          },
        }),
      }),
      transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> =>
        fn(dbInstance),
    };
    return dbInstance;
  },
}));

function buildSeededQuestionRows(batchId: number): QuestionRow[] {
  const defaults = getDefaultBatchQuestions();
  return defaults.map((q, index) => ({
    id: index + 1,
    batchId,
    stage: q.stage,
    orderIndex: q.orderIndex,
    type: q.type,
    title: q.title,
    promptTemplate: q.promptTemplate,
    codeTemplate: q.codeTemplate,
    configJson: q.config,
    points: q.points,
    isActive: q.isActive,
    createdAt: new Date("2026-12-03T09:00:00.000Z"),
  }));
}

function extractCookieHeader(setCookieHeader: string | null): string {
  if (!setCookieHeader) return "";
  return setCookieHeader.split(";")[0] ?? "";
}

describe("candidate device lock, stage lock, and submit grace window", () => {
  it("Review Focus #3: rejects active device collision with 409 and allows re-entry after Proctor resets device lock", () => {
    const locked = evaluateJoinEligibility({
      activeSessionHash: "device-a",
      status: "in_progress",
      batchStatus: "running",
    });
    expect(locked).toEqual({
      allowed: false,
      httpStatus: 409,
      reason: "device_locked",
    });

    const afterReset = evaluateJoinEligibility({
      activeSessionHash: null,
      status: "in_progress",
      batchStatus: "running",
    });
    expect(afterReset).toEqual({ allowed: true });
  });

  it("enforces frozen, ended, draft, and already-submitted join eligibility rules", () => {
    expect(
      evaluateJoinEligibility({
        activeSessionHash: null,
        status: "frozen",
        batchStatus: "running",
      })
    ).toEqual({ allowed: false, httpStatus: 403, reason: "frozen" });

    expect(
      evaluateJoinEligibility({
        activeSessionHash: null,
        status: "in_progress",
        batchStatus: "ended",
      })
    ).toEqual({ allowed: false, httpStatus: 403, reason: "batch_ended" });

    expect(
      evaluateJoinEligibility({
        activeSessionHash: null,
        status: "not_joined",
        batchStatus: "draft",
      })
    ).toEqual({ allowed: false, httpStatus: 403, reason: "batch_not_open" });

    expect(
      evaluateJoinEligibility({
        activeSessionHash: null,
        status: "submitted",
        batchStatus: "running",
      })
    ).toEqual({ allowed: false, httpStatus: 403, reason: "already_submitted" });

    expect(
      evaluateJoinEligibility({
        activeSessionHash: null,
        status: "not_joined",
        batchStatus: "lobby",
      })
    ).toEqual({ allowed: true });
  });

  it("Review Focus #4: accepts final submit up to +15s grace window, caps submittedAt <= endsAt, and rejects >15s", () => {
    const endsAt = new Date("2026-12-03T10:15:00.000Z");
    const beforeEnd = new Date("2026-12-03T10:14:30.000Z");
    const withinGrace = new Date("2026-12-03T10:15:12.000Z");
    const exactEdge = new Date("2026-12-03T10:15:15.000Z");
    const afterGrace = new Date("2026-12-03T10:15:16.000Z");

    expect(SUBMIT_GRACE_WINDOW_MS).toBe(15_000);
    expect(isWithinSubmitGraceWindow(endsAt, beforeEnd)).toBe(true);
    expect(isWithinSubmitGraceWindow(endsAt, withinGrace)).toBe(true);
    expect(isWithinSubmitGraceWindow(endsAt, exactEdge)).toBe(true);
    expect(isWithinSubmitGraceWindow(endsAt, afterGrace)).toBe(false);

    expect(capSubmittedAt(endsAt, withinGrace).toISOString()).toBe(
      endsAt.toISOString()
    );
    expect(capSubmittedAt(endsAt, beforeEnd).toISOString()).toBe(
      beforeEnd.toISOString()
    );
    expect(SYNC_MAX_BYTES).toBe(65536);
  });

  it("enforces one-way stage lock and monotonic stage progression (0 -> 1 -> 2 -> 3)", () => {
    expect(canAccessStage(0, 0)).toBe(true);
    expect(canAccessStage(0, 1)).toBe(false);
    expect(canAccessStage(1, 0)).toBe(false);
    expect(canAccessStage(1, 1)).toBe(true);
    expect(canAccessStage(1, 2)).toBe(false);
    expect(canAccessStage(2, 1)).toBe(false);
    expect(canAccessStage(2, 2)).toBe(true);
    expect(canAccessStage(3, 2)).toBe(false);
    expect(canAccessStage(3, 3)).toBe(true);

    expect(getNextStage(0)).toBe(1);
    expect(getNextStage(1)).toBe(2);
    expect(getNextStage(2)).toBe(3);
    expect(getNextStage(3)).toBeNull();
  });

  it("rejects sync payloads exceeding 65,536 bytes with 413 in readLimitedSyncJson", async () => {
    const oversized = JSON.stringify({ pad: "x".repeat(SYNC_MAX_BYTES) });
    const req = new Request("http://localhost/api/arena/sync", {
      method: "POST",
      body: oversized,
    });
    const res = await readLimitedSyncJson(req);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.response.status).toBe(413);
      expect(res.response.headers.get("cache-control")).toBe(
        "no-store, max-age=0"
      );
    }
  });
});

describe("Candidate API routes lifecycle, device lock, 64KB sync, and grace window", () => {
  const originalSessionSecret = process.env.SESSION_SECRET;
  const originalDatabaseUrl = process.env.DATABASE_URL;
  const rawToken = "TRIAL-ABCD-2345";

  beforeEach(() => {
    process.env.SESSION_SECRET = "test-secret-minimum-32-characters-long!!";
    delete process.env.DATABASE_URL;
    resetInMemoryRateLimits();
    invalidateBatchStatusCache();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-03T10:05:00.000Z"));

    mockState.current = {
      batch: {
        id: 1,
        slug: "batch-1",
        title: "The Trial Batch 1",
        subtitle: "Intern Selection",
        durationSeconds: 900,
        knowledgeDurationSeconds: 0,
        status: "running",
        startedAt: new Date("2026-12-03T10:00:00.000Z"),
        endsAt: new Date("2026-12-03T10:15:00.000Z"),
        createdAt: new Date("2026-12-03T09:00:00.000Z"),
      },
      participant: {
        id: 10,
        batchId: 1,
        name: "Budi Santoso",
        email: "budi@example.com",
        affiliation: "Lab A",
        tokenHash: hashToken(rawToken),
        tokenCode: rawToken,
        variantSeed: 424242,
        activeSessionHash: null,
        status: "not_joined",
        currentStage: 1,
        startedAt: null,
        techStartedAt: null,
        techEndsAt: null,
        submittedAt: null,
        technicalScore: 0,
        knowledgeScore: 0,
        stage1Score: 0,
        stage2Score: 0,
        stage3Score: 0,
        trustScore: 100,
        disqualifiedReason: null,
        lastSeenAt: null,
        createdAt: new Date("2026-12-03T09:00:00.000Z"),
      },
      questions: buildSeededQuestionRows(1),
      submissions: [],
      integrityEvents: [],
      replayChunks: [],
      participantUpdatePatches: [],
    };
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    mockState.current = null;
    await Promise.all([shutdownStage2WorkerPool(), shutdownStage3WorkerPool()]);
    if (originalSessionSecret === undefined) {
      delete process.env.SESSION_SECRET;
    } else {
      process.env.SESSION_SECRET = originalSessionSecret;
    }
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it("exports force-dynamic and returns 401 with no-store on unauthenticated arena routes", async () => {
    const joinRoute = await import("@/app/api/join/route");
    const statusRoute = await import("@/app/api/arena/status/route");
    const stageRoute = await import("@/app/api/arena/stage/route");
    const syncRoute = await import("@/app/api/arena/sync/route");
    const submitStageRoute = await import("@/app/api/arena/submit-stage/route");
    const submitRoute = await import("@/app/api/arena/submit/route");

    expect(joinRoute.dynamic).toBe("force-dynamic");
    expect(statusRoute.dynamic).toBe("force-dynamic");
    expect(stageRoute.dynamic).toBe("force-dynamic");
    expect(syncRoute.dynamic).toBe("force-dynamic");
    expect(submitStageRoute.dynamic).toBe("force-dynamic");
    expect(submitRoute.dynamic).toBe("force-dynamic");

    const responses = await Promise.all([
      statusRoute.GET(new Request("http://localhost/api/arena/status")),
      stageRoute.GET(new Request("http://localhost/api/arena/stage")),
      syncRoute.POST(
        new Request("http://localhost/api/arena/sync", {
          method: "POST",
          body: "{}",
        })
      ),
      submitStageRoute.POST(
        new Request("http://localhost/api/arena/submit-stage", {
          method: "POST",
          body: JSON.stringify({ stage: 1, answers: [] }),
        })
      ),
      submitRoute.POST(
        new Request("http://localhost/api/arena/submit", {
          method: "POST",
          body: "{}",
        })
      ),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store, max-age=0");
    }
  });

  it("enforces device lock collision (409), crash recovery re-entry, stale cookie rejection (401), and one-way stage lock", async () => {
    const joinRoute = await import("@/app/api/join/route");
    const statusRoute = await import("@/app/api/arena/status/route");
    const stageRoute = await import("@/app/api/arena/stage/route");
    const syncRoute = await import("@/app/api/arena/sync/route");
    const submitStageRoute = await import("@/app/api/arena/submit-stage/route");

    // 1. Device A joins successfully
    const joinARes = await joinRoute.POST(
      new Request("http://localhost/api/join", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "10.1.0.1",
        },
        body: JSON.stringify({ token: rawToken }),
      })
    );
    expect(joinARes.status).toBe(200);
    const cookieA = extractCookieHeader(joinARes.headers.get("set-cookie"));
    expect(cookieA).toContain("trial_participant=");

    const joinAJson = await joinARes.json();
    expect(joinAJson.participant.status).toBe("in_progress");
    expect(joinAJson.participant.currentStage).toBe(1);
    expect(JSON.stringify(joinAJson)).not.toContain("variantSeed");
    expect(JSON.stringify(joinAJson)).not.toContain("tokenHash");

    // 2. Device B collides with active lock -> 409 device_locked
    const joinBBlocked = await joinRoute.POST(
      new Request("http://localhost/api/join", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "10.1.0.2",
        },
        body: JSON.stringify({ token: rawToken }),
      })
    );
    expect(joinBBlocked.status).toBe(409);
    const joinBBlockedJson = await joinBBlocked.json();
    expect(joinBBlockedJson.reason).toBe("device_locked");

    // 3. Stage 1 payload never leaks answers; Stage 2 request is locked (403)
    const stage1Res = await stageRoute.GET(
      new Request("http://localhost/api/arena/stage?stage=1", {
        headers: { cookie: cookieA },
      })
    );
    expect(stage1Res.status).toBe(200);
    const stage1Json = await stage1Res.json();
    expect(stage1Json.stage).toBe(1);
    expect(stage1Json.questions).toHaveLength(7);
    const stage1Serialized = JSON.stringify(stage1Json);
    expect(stage1Serialized).not.toContain("correctAnswer");
    expect(stage1Serialized).not.toContain("referenceSql");
    expect(stage1Serialized).not.toContain("hiddenTests");

    const lockedStage2Res = await stageRoute.GET(
      new Request("http://localhost/api/arena/stage?stage=2", {
        headers: { cookie: cookieA },
      })
    );
    expect(lockedStage2Res.status).toBe(403);

    // 4. Submit Stage 1 -> advances 1 -> 2, response never leaks scores
    const submitS1Res = await submitStageRoute.POST(
      new Request("http://localhost/api/arena/submit-stage", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cookieA,
        },
        body: JSON.stringify({
          stage: 1,
          answers: [{ questionId: 1, answerPayload: { selectedOption: "A" } }],
        }),
      })
    );
    expect(submitS1Res.status).toBe(200);
    const submitS1Json = await submitS1Res.json();
    expect(submitS1Json.completedStage).toBe(1);
    expect(submitS1Json.currentStage).toBe(2);
    expect(submitS1Json.score).toBeUndefined();
    expect(submitS1Json.technicalScore).toBeUndefined();

    // Sync Stage 2 draft + replay chunk + integrity event before simulated crash
    const stage2Q = mockState.current!.questions.find((q) => q.stage === 2)!;
    const syncRes = await syncRoute.POST(
      new Request("http://localhost/api/arena/sync", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cookieA,
        },
        body: JSON.stringify({
          drafts: [
            {
              questionId: stage2Q.id,
              answerPayload: { sql: "SELECT 1" },
            },
          ],
          replayChunks: [
            {
              questionId: stage2Q.id,
              seqIndex: 0,
              events: [{ t: 100, d: "SELECT 1" }],
            },
            {
              questionId: stage2Q.id,
              seqIndex: 0,
              events: [{ t: 100, d: "duplicate" }],
            },
          ],
          integrityEvents: [
            { eventType: "window_blur", durationMs: 6000 },
          ],
        }),
      })
    );
    expect(syncRes.status).toBe(200);
    const syncJson = await syncRes.json();
    expect(syncJson.frozen).toBe(false);
    expect(syncJson.trustScore).toBe(88);
    expect(mockState.current!.replayChunks).toHaveLength(1);

    // 5. Proctor resets device lock -> stale cookieA is rejected with 401
    mockState.current!.participant!.activeSessionHash = null;

    const staleStatusRes = await statusRoute.GET(
      new Request("http://localhost/api/arena/status", {
        headers: { cookie: cookieA },
      })
    );
    expect(staleStatusRes.status).toBe(401);

    // 6. Device B re-joins with preserved stage 2, trustScore 88, and saved draft
    const joinBRes = await joinRoute.POST(
      new Request("http://localhost/api/join", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "10.1.0.2",
        },
        body: JSON.stringify({ token: rawToken }),
      })
    );
    expect(joinBRes.status).toBe(200);
    const cookieB = extractCookieHeader(joinBRes.headers.get("set-cookie"));
    const joinBJson = await joinBRes.json();
    expect(joinBJson.participant.currentStage).toBe(2);
    expect(joinBJson.participant.trustScore).toBe(88);

    const recoveredStage2 = await stageRoute.GET(
      new Request("http://localhost/api/arena/stage", {
        headers: { cookie: cookieB },
      })
    );
    expect(recoveredStage2.status).toBe(200);
    const recoveredJson = await recoveredStage2.json();
    expect(recoveredJson.stage).toBe(2);
    expect(recoveredJson.drafts).toEqual([
      {
        questionId: stage2Q.id,
        answerPayload: { sql: "SELECT 1" },
        defenseAnswer: null,
      },
    ]);

    // Original stale cookieA stays rejected even after Device B re-joined
    const staleAfterRejoin = await stageRoute.GET(
      new Request("http://localhost/api/arena/stage", {
        headers: { cookie: cookieA },
      })
    );
    expect(staleAfterRejoin.status).toBe(401);
  });

  it("enforces 64KB sync cap (413), +15s final submit grace window with capped submittedAt, and >15s rejection (403)", async () => {
    const joinRoute = await import("@/app/api/join/route");
    const syncRoute = await import("@/app/api/arena/sync/route");
    const submitRoute = await import("@/app/api/arena/submit/route");

    const joinRes = await joinRoute.POST(
      new Request("http://localhost/api/join", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "10.2.0.1",
        },
        body: JSON.stringify({ token: rawToken }),
      })
    );
    const cookie = extractCookieHeader(joinRes.headers.get("set-cookie"));

    // Oversize sync payload (> 65536 bytes) -> 413
    const oversizeBody = JSON.stringify({
      drafts: [
        {
          questionId: 8,
          answerPayload: { code: "a".repeat(SYNC_MAX_BYTES) },
        },
      ],
    });
    const oversizeRes = await syncRoute.POST(
      new Request("http://localhost/api/arena/sync", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie,
        },
        body: oversizeBody,
      })
    );
    expect(oversizeRes.status).toBe(413);

    // Move participant to Stage 3 and save a draft without Defense answer
    mockState.current!.participant!.currentStage = 3;
    const stage3Q = mockState.current!.questions.find((q) => q.stage === 3)!;
    const draftSyncRes = await syncRoute.POST(
      new Request("http://localhost/api/arena/sync", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie,
        },
        body: JSON.stringify({
          drafts: [
            {
              questionId: stage3Q.id,
              answerPayload: {
                code: "function rankTriageQueue() { return []; }",
              },
            },
          ],
        }),
      })
    );
    expect(draftSyncRes.status).toBe(200);

    // Advance time to endsAt + 16s -> rejected with 403
    vi.setSystemTime(new Date("2026-12-03T10:15:16.000Z"));
    const expiredRes = await submitRoute.POST(
      new Request("http://localhost/api/arena/submit", {
        method: "POST",
        headers: { cookie },
      })
    );
    expect(expiredRes.status).toBe(403);

    // Rewind time to endsAt + 10s (within +15s grace window) -> accepted & capped at endsAt
    vi.setSystemTime(new Date("2026-12-03T10:15:10.000Z"));
    const graceSubmitRes = await submitRoute.POST(
      new Request("http://localhost/api/arena/submit", {
        method: "POST",
        headers: { cookie },
      })
    );
    expect(graceSubmitRes.status).toBe(200);
    const graceJson = await graceSubmitRes.json();
    expect(graceJson).toEqual({
      ok: true,
      submittedAt: "2026-12-03T10:15:00.000Z",
      completionSeconds: 900,
    });
    expect(mockState.current!.participant!.status).toBe("submitted");
    // Unanswered Stage 3 Defense scored as 0
    const stage3Sub = mockState.current!.submissions.find(
      (s) => s.questionId === stage3Q.id
    );
    expect(stage3Sub).toBeDefined();
    expect(stage3Sub!.serverVerifiedAt).not.toBeNull();
  });

  it("rate-limits /api/join (429) and rejects invalid tokens (401)", async () => {
    const joinRoute = await import("@/app/api/join/route");

    const invalidRes = await joinRoute.POST(
      new Request("http://localhost/api/join", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "10.3.0.1",
        },
        body: JSON.stringify({ token: "TRIAL-BAD0-0000" }),
      })
    );
    expect(invalidRes.status).toBe(401);

    for (let i = 0; i < 19; i += 1) {
      await joinRoute.POST(
        new Request("http://localhost/api/join", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": "10.3.0.1",
          },
          body: JSON.stringify({ token: "TRIAL-BAD0-0000" }),
        })
      );
    }

    const limitedRes = await joinRoute.POST(
      new Request("http://localhost/api/join", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "10.3.0.1",
        },
        body: JSON.stringify({ token: rawToken }),
      })
    );
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.headers.get("retry-after")).toBeTruthy();
  });

  it("preserves previously synced answerPayloadJson and defenseAnswerJson across partial syncs and partial final submit", async () => {
    const { materializeQuestionForServer } = await import("@/lib/trial/variants");
    const joinRoute = await import("@/app/api/join/route");
    const syncRoute = await import("@/app/api/arena/sync/route");
    const submitRoute = await import("@/app/api/arena/submit/route");

    const joinRes = await joinRoute.POST(
      new Request("http://localhost/api/join", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "10.4.0.1",
        },
        body: JSON.stringify({ token: rawToken }),
      })
    );
    const cookie = extractCookieHeader(joinRes.headers.get("set-cookie"));

    mockState.current!.participant!.currentStage = 3;
    const stage3Q = mockState.current!.questions.find((q) => q.stage === 3)!;
    const serverSpec = materializeQuestionForServer(
      stage3Q,
      mockState.current!.participant!.variantSeed
    );

    const validStage3Code = `
      function ${serverSpec.entryFunctionName}(items, discountPercent = 0) {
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

    // 1. First sync saves both code and defenseAnswer
    const syncBothRes = await syncRoute.POST(
      new Request("http://localhost/api/arena/sync", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie,
        },
        body: JSON.stringify({
          drafts: [
            {
              questionId: stage3Q.id,
              answerPayload: { code: validStage3Code },
              defenseAnswer: { selectedOption: serverSpec.defenseCorrectAnswer },
            },
          ],
        }),
      })
    );
    expect(syncBothRes.status).toBe(200);

    // 2. Partial sync updating ONLY code (omitting defenseAnswer) must preserve defenseAnswerJson
    const syncCodeOnlyRes = await syncRoute.POST(
      new Request("http://localhost/api/arena/sync", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie,
        },
        body: JSON.stringify({
          drafts: [
            {
              questionId: stage3Q.id,
              answerPayload: { code: `${validStage3Code}\n// edited` },
            },
          ],
        }),
      })
    );
    expect(syncCodeOnlyRes.status).toBe(200);

    const savedAfterCodeSync = mockState.current!.submissions.find(
      (s) => s.questionId === stage3Q.id
    );
    expect(savedAfterCodeSync?.defenseAnswerJson).toEqual({
      selectedOption: serverSpec.defenseCorrectAnswer,
    });

    // 3. Partial sync updating ONLY defenseAnswer (omitting answerPayload) must preserve answerPayloadJson
    const syncDefenseOnlyRes = await syncRoute.POST(
      new Request("http://localhost/api/arena/sync", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie,
        },
        body: JSON.stringify({
          drafts: [
            {
              questionId: stage3Q.id,
              defenseAnswer: { selectedOption: "A" },
            },
          ],
        }),
      })
    );
    expect(syncDefenseOnlyRes.status).toBe(200);
    expect(savedAfterCodeSync?.answerPayloadJson).toEqual({
      code: `${validStage3Code}\n// edited`,
    });

    // 4. Final submit sends ONLY defenseAnswer (omitting answerPayload) -> must preserve synced code and grade both
    const submitRes = await submitRoute.POST(
      new Request("http://localhost/api/arena/submit", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie,
        },
        body: JSON.stringify({
          answers: [
            {
              questionId: stage3Q.id,
              defenseAnswer: { selectedOption: serverSpec.defenseCorrectAnswer },
            },
          ],
        }),
      })
    );
    expect(submitRes.status).toBe(200);

    const finalSub = mockState.current!.submissions.find(
      (s) => s.questionId === stage3Q.id
    );
    expect(finalSub?.answerPayloadJson).toEqual({
      code: `${validStage3Code}\n// edited`,
    });
    expect(finalSub?.defenseAnswerJson).toEqual({
      selectedOption: serverSpec.defenseCorrectAnswer,
    });
    expect(finalSub?.scoreAwarded).toBe(stage3Q.points);
    expect(mockState.current!.participant!.stage3Score).toBe(stage3Q.points);
  });

  it("omits trustScore from participant update when integrityEvents is empty so concurrent deductions are never overwritten", async () => {
    const joinRoute = await import("@/app/api/join/route");
    const syncRoute = await import("@/app/api/arena/sync/route");

    const joinRes = await joinRoute.POST(
      new Request("http://localhost/api/join", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "10.5.0.1",
        },
        body: JSON.stringify({ token: rawToken }),
      })
    );
    const cookie = extractCookieHeader(joinRes.headers.get("set-cookie"));

    mockState.current!.participant!.trustScore = 88;
    mockState.current!.participantUpdatePatches = [];

    const emptySyncRes = await syncRoute.POST(
      new Request("http://localhost/api/arena/sync", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie,
        },
        body: JSON.stringify({
          drafts: [],
          replayChunks: [],
          integrityEvents: [],
        }),
      })
    );
    expect(emptySyncRes.status).toBe(200);
    expect(mockState.current!.participantUpdatePatches).toHaveLength(1);
    expect("trustScore" in mockState.current!.participantUpdatePatches[0]!).toBe(
      false
    );
    expect(mockState.current!.participant!.trustScore).toBe(88);
  });

  it("supports 4-stage dual timers: grades Stage 0 into knowledgeScore, starts Stage 1-3 techEndsAt, and auto-advances past Stage 0 expiry", async () => {
    const { materializeQuestionForServer } = await import("@/lib/trial/variants");
    const joinRoute = await import("@/app/api/join/route");
    const statusRoute = await import("@/app/api/arena/status/route");
    const submitStageRoute = await import("@/app/api/arena/submit-stage/route");

    const startedAt = new Date("2026-12-03T10:00:00.000Z");
    const batchEndsAt = new Date("2026-12-03T10:35:00.000Z"); // 10m + 25m
    mockState.current!.batch.knowledgeDurationSeconds = 600;
    mockState.current!.batch.durationSeconds = 1500;
    mockState.current!.batch.startedAt = startedAt;
    mockState.current!.batch.endsAt = batchEndsAt;
    mockState.current!.participant!.currentStage = 0;

    expect(computeKnowledgeEndsAt(mockState.current!.batch)?.toISOString()).toBe(
      "2026-12-03T10:10:00.000Z"
    );

    const joinRes = await joinRoute.POST(
      new Request("http://localhost/api/join", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "10.6.0.1",
        },
        body: JSON.stringify({ token: rawToken }),
      })
    );
    const cookie = extractCookieHeader(joinRes.headers.get("set-cookie"));

    // During Stage 0 at 10:05, active timer is Knowledge deadline (10:10)
    const statusS0 = await (
      await statusRoute.GET(
        new Request("http://localhost/api/arena/status", { headers: { cookie } })
      )
    ).json();
    expect(statusS0.timerScope).toBe("knowledge");
    expect(statusS0.endsAt).toBe("2026-12-03T10:10:00.000Z");

    // Grade Stage 0 early at 10:05 -> knowledgeScore saved separately from technicalScore,
    // currentStage advances 0 -> 1, and dedicated 25m technical timer runs until 10:30
    const s0Questions = mockState.current!.questions.filter((q) => q.stage === 0);
    const answers = s0Questions.map((q) => ({
      questionId: q.id,
      answerPayload: {
        selectedOption: materializeQuestionForServer(
          q,
          mockState.current!.participant!.variantSeed
        ).correctAnswer,
      },
    }));

    const submitS0Res = await submitStageRoute.POST(
      new Request("http://localhost/api/arena/submit-stage", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ stage: 0, answers }),
      })
    );
    expect(submitS0Res.status).toBe(200);
    const submitS0Json = await submitS0Res.json();
    expect(submitS0Json.currentStage).toBe(1);
    expect(submitS0Json.techEndsAt).toBe("2026-12-03T10:30:00.000Z");

    expect(mockState.current!.participant!.knowledgeScore).toBe(100);
    expect(mockState.current!.participant!.technicalScore).toBe(0);

    const activeAfterS0 = resolveParticipantActiveTimer(
      mockState.current!.participant!,
      mockState.current!.batch
    );
    expect(activeAfterS0.timerScope).toBe("technical");
    expect(activeAfterS0.activeEndsAt?.toISOString()).toBe(
      "2026-12-03T10:30:00.000Z"
    );

    // Check computeTechnicalWindow clamps to batchEndsAt if submitted after 10:10
    const lateWin = computeTechnicalWindow(
      new Date("2026-12-03T10:12:00.000Z"),
      mockState.current!.batch
    );
    expect(lateWin.techStartedAt.toISOString()).toBe("2026-12-03T10:10:00.000Z");
    expect(lateWin.techEndsAt.toISOString()).toBe("2026-12-03T10:35:00.000Z");

    // Verify auto-advance when Stage 0 candidate arrives past 10:10:15 grace window
    mockState.current!.participant!.currentStage = 0;
    mockState.current!.participant!.techStartedAt = null;
    mockState.current!.participant!.techEndsAt = null;
    vi.setSystemTime(new Date("2026-12-03T10:10:20.000Z"));
    const statusAfterExpiry = await (
      await statusRoute.GET(
        new Request("http://localhost/api/arena/status", { headers: { cookie } })
      )
    ).json();
    expect(statusAfterExpiry.participant.currentStage).toBe(1);
    expect(statusAfterExpiry.timerScope).toBe("technical");
    expect(statusAfterExpiry.endsAt).toBe("2026-12-03T10:35:00.000Z");
  });
});
