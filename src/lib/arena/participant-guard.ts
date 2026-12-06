import { and, asc, eq, ne } from "drizzle-orm";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { getDb } from "@/db/index";
import { ensureDatabaseReady } from "@/db/migrate";
import {
  batches,
  participants,
  questions,
  submissions,
  type ParticipantRow,
} from "@/db/schema";
import { jsonNoStore } from "@/lib/api/http";
import { gradeAndPersistQuestions } from "@/lib/arena/grading-service";
import {
  PARTICIPANT_COOKIE_NAME,
  verifyParticipantCookie,
  type ParticipantSessionPayload,
} from "@/lib/auth/session";
import {
  getCachedBatchStatus,
  type BatchStatus,
  type BatchStatusSnapshot,
} from "@/lib/cache/batch-status";

export const SYNC_MAX_BYTES = 65536;
export const SUBMIT_GRACE_WINDOW_MS = 15_000;

export type ParticipantStatus =
  | "not_joined"
  | "lobby"
  | "in_progress"
  | "submitted"
  | "frozen";

export type JoinDeniedReason =
  | "frozen"
  | "batch_ended"
  | "batch_not_open"
  | "device_locked"
  | "already_submitted";

export interface JoinEligibilityInput {
  activeSessionHash: string | null;
  status: ParticipantStatus;
  batchStatus: BatchStatus;
}

export type JoinEligibilityResult =
  | { allowed: true }
  | { allowed: false; httpStatus: 403 | 409; reason: JoinDeniedReason };

/**
 * Evaluates whether a candidate token can open/re-claim a device-locked session.
 * Rejects active device collisions with 409 (`device_locked`) and frozen/ended/unopened
 * states with 403; allows re-entry when Proctor resets `activeSessionHash` to `null`.
 */
export function evaluateJoinEligibility(
  input: JoinEligibilityInput
): JoinEligibilityResult {
  if (input.status === "frozen") {
    return { allowed: false, httpStatus: 403, reason: "frozen" };
  }

  if (input.batchStatus === "ended") {
    return { allowed: false, httpStatus: 403, reason: "batch_ended" };
  }

  if (input.batchStatus === "draft") {
    return { allowed: false, httpStatus: 403, reason: "batch_not_open" };
  }

  if (input.status === "submitted") {
    return { allowed: false, httpStatus: 403, reason: "already_submitted" };
  }

  if (input.activeSessionHash !== null && input.activeSessionHash.length > 0) {
    return { allowed: false, httpStatus: 409, reason: "device_locked" };
  }

  return { allowed: true };
}

/**
 * Returns true if `now` is at or before `endsAt + 15_000ms` (grace window for `00:00` auto-submit).
 */
export function isWithinSubmitGraceWindow(endsAt: Date, now: Date): boolean {
  const endsAtMs = endsAt.getTime();
  const nowMs = now.getTime();
  if (!Number.isFinite(endsAtMs) || !Number.isFinite(nowMs)) {
    return false;
  }
  return nowMs <= endsAtMs + SUBMIT_GRACE_WINDOW_MS;
}

/**
 * Caps `submittedAt` to never exceed authoritative `endsAt` when submitted inside the grace window.
 */
export function capSubmittedAt(endsAt: Date, now: Date): Date {
  if (now.getTime() > endsAt.getTime()) {
    return new Date(endsAt.getTime());
  }
  return new Date(now.getTime());
}

/**
 * Enforces one-way stage lock: candidates may only access their exact `currentStage` (`0..3`).
 */
export function canAccessStage(
  currentStage: number,
  requestedStage: number
): boolean {
  return (
    Number.isInteger(currentStage) &&
    Number.isInteger(requestedStage) &&
    currentStage >= 0 &&
    currentStage <= 3 &&
    requestedStage === currentStage
  );
}

/**
 * Advances one-way stage progression (`0 -> 1 -> 2 -> 3`); returns `null` when already at Stage 3.
 */
export function getNextStage(currentStage: number): 1 | 2 | 3 | null {
  if (currentStage === 0) return 1;
  if (currentStage === 1) return 2;
  if (currentStage === 2) return 3;
  return null;
}

export function hasKnowledgeStage(batch: {
  knowledgeDurationSeconds?: number | null;
}): boolean {
  return (batch.knowledgeDurationSeconds ?? 0) > 0;
}

/**
 * Returns the authoritative deadline for Stage 0 (Knowledge Sprint), capped at `batch.endsAt`.
 */
export function computeKnowledgeEndsAt(batch: {
  startedAt: Date | string | null;
  endsAt: Date | string | null;
  knowledgeDurationSeconds?: number | null;
}): Date | null {
  if (!hasKnowledgeStage(batch)) return null;
  const startedAt = toDateOrNull(batch.startedAt);
  if (!startedAt) return null;

  const rawMs = startedAt.getTime() + (batch.knowledgeDurationSeconds ?? 0) * 1000;
  const batchEndsAt = toDateOrNull(batch.endsAt);
  if (batchEndsAt && rawMs > batchEndsAt.getTime()) {
    return new Date(batchEndsAt.getTime());
  }
  return new Date(rawMs);
}

/**
 * Computes `{ techStartedAt, techEndsAt }` when a candidate finishes Stage 0 (either early
 * or when Stage 0's dedicated timer expires) so Stages 1-3 get a full technical window
 * capped cleanly by `batch.endsAt`.
 */
export function computeTechnicalWindow(
  now: Date,
  batch: {
    startedAt: Date | string | null;
    endsAt: Date | string | null;
    durationSeconds: number;
    knowledgeDurationSeconds?: number | null;
  }
): { techStartedAt: Date; techEndsAt: Date } {
  const knowledgeEndsAt = computeKnowledgeEndsAt(batch);
  const techStartedAt =
    knowledgeEndsAt && now.getTime() > knowledgeEndsAt.getTime()
      ? new Date(knowledgeEndsAt.getTime())
      : new Date(now.getTime());

  const rawTechEndsMs = techStartedAt.getTime() + batch.durationSeconds * 1000;
  const batchEndsAt = toDateOrNull(batch.endsAt);
  const techEndsAt =
    batchEndsAt && rawTechEndsMs > batchEndsAt.getTime()
      ? new Date(batchEndsAt.getTime())
      : new Date(rawTechEndsMs);

  return { techStartedAt, techEndsAt };
}

/**
 * Resolves which timer deadline applies to the participant's current stage (`knowledge` vs `technical`).
 */
export function resolveParticipantActiveTimer(
  participant: Pick<ParticipantRow, "currentStage" | "techEndsAt">,
  batch: {
    startedAt: Date | string | null;
    endsAt: Date | string | null;
    knowledgeDurationSeconds?: number | null;
  }
): { timerScope: "knowledge" | "technical"; activeEndsAt: Date | null } {
  if (participant.currentStage === 0 && hasKnowledgeStage(batch)) {
    return {
      timerScope: "knowledge",
      activeEndsAt: computeKnowledgeEndsAt(batch),
    };
  }

  const batchEndsAt = toDateOrNull(batch.endsAt);
  const techEndsAt = toDateOrNull(participant.techEndsAt);
  if (!techEndsAt) {
    return { timerScope: "technical", activeEndsAt: batchEndsAt };
  }
  if (batchEndsAt && techEndsAt.getTime() > batchEndsAt.getTime()) {
    return { timerScope: "technical", activeEndsAt: batchEndsAt };
  }
  return { timerScope: "technical", activeEndsAt: techEndsAt };
}

/**
 * If Stage 0 (Knowledge Sprint) expired past the 15s grace window while the batch is still running,
 * server-grades saved Stage 0 drafts and atomically advances `currentStage` from `0 -> 1`.
 */
export async function autoAdvanceExpiredKnowledgeStage(
  participant: ParticipantRow,
  batch: {
    id: number;
    status: BatchStatus;
    startedAt: Date | string | null;
    endsAt: Date | string | null;
    durationSeconds: number;
    knowledgeDurationSeconds?: number | null;
  },
  now: Date
): Promise<ParticipantRow> {
  if (
    batch.status !== "running" ||
    participant.status === "frozen" ||
    participant.status === "submitted" ||
    participant.currentStage !== 0 ||
    !hasKnowledgeStage(batch)
  ) {
    return participant;
  }

  const knowledgeEndsAt = computeKnowledgeEndsAt(batch);
  if (!knowledgeEndsAt || isWithinSubmitGraceWindow(knowledgeEndsAt, now)) {
    return participant;
  }

  const db = getDb();
  const stage0Questions = await db
    .select()
    .from(questions)
    .where(
      and(
        eq(questions.batchId, participant.batchId),
        eq(questions.stage, 0),
        eq(questions.isActive, true)
      )
    )
    .orderBy(asc(questions.orderIndex), asc(questions.id));

  const existingStage0Subs = await db
    .select()
    .from(submissions)
    .where(
      and(
        eq(submissions.participantId, participant.id),
        eq(submissions.stage, 0)
      )
    );

  const breakdown = await gradeAndPersistQuestions({
    participant,
    targetQuestions: stage0Questions,
    existingSubmissions: existingStage0Subs,
    incomingAnswers: [],
    effectiveSubmittedAt: knowledgeEndsAt,
    now,
  });

  const { techStartedAt, techEndsAt } = computeTechnicalWindow(now, batch);

  await db
    .update(participants)
    .set({
      currentStage: 1,
      knowledgeScore: breakdown.knowledgeScore,
      techStartedAt,
      techEndsAt,
      status: "in_progress",
      startedAt: participant.startedAt ?? now,
      lastSeenAt: now,
    })
    .where(
      and(
        eq(participants.id, participant.id),
        eq(participants.currentStage, 0),
        ne(participants.status, "frozen"),
        ne(participants.status, "submitted")
      )
    );

  const [fresh] = await db
    .select()
    .from(participants)
    .where(eq(participants.id, participant.id))
    .limit(1);

  return fresh ?? participant;
}

/**
 * Converts a Date or ISO timestamp string into a Date instance, or null if absent/invalid.
 */
export function toDateOrNull(
  value: Date | string | null | undefined
): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Converts a Date or ISO timestamp string into an ISO-8601 string, or null if absent/invalid.
 */
export function toIsoOrNull(
  value: Date | string | null | undefined
): string | null {
  const date = toDateOrNull(value);
  return date ? date.toISOString() : null;
}

/**
 * Reads the participant JWT from Next.js cookies or fallback `Cookie` request header.
 */
export async function readParticipantSession(
  request?: Request
): Promise<ParticipantSessionPayload | null> {
  let token: string | undefined;

  try {
    const cookieStore = await cookies();
    token = cookieStore.get(PARTICIPANT_COOKIE_NAME)?.value;
  } catch {
    // Outside Next.js request context (e.g., direct Vitest handler invocation)
  }

  if (!token && request) {
    const rawCookie = request.headers.get("cookie");
    if (rawCookie) {
      for (const segment of rawCookie.split(";")) {
        const eqIdx = segment.indexOf("=");
        if (eqIdx === -1) continue;
        const key = segment.slice(0, eqIdx).trim();
        if (key === PARTICIPANT_COOKIE_NAME) {
          try {
            token = decodeURIComponent(segment.slice(eqIdx + 1).trim());
          } catch {
            token = segment.slice(eqIdx + 1).trim();
          }
          break;
        }
      }
    }
  }

  if (!token) {
    return null;
  }

  return verifyParticipantCookie(token);
}

export type ParticipantAuthResult =
  | {
      ok: true;
      participant: ParticipantRow;
      session: ParticipantSessionPayload;
    }
  | { ok: false; response: NextResponse };

/**
 * Authenticates the participant cookie AND verifies `activeSessionHash` matches DB
 * so stale/reset device sessions are immediately rejected with `401`.
 */
export async function requireActiveParticipant(
  request: Request
): Promise<ParticipantAuthResult> {
  const session = await readParticipantSession(request);
  if (!session) {
    return {
      ok: false,
      response: jsonNoStore({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  await ensureDatabaseReady();
  const db = getDb();

  const [participant] = await db
    .select()
    .from(participants)
    .where(
      and(
        eq(participants.id, session.participantId),
        eq(participants.batchId, session.batchId)
      )
    )
    .limit(1);

  if (
    !participant ||
    !participant.activeSessionHash ||
    participant.activeSessionHash !== session.sessionHash
  ) {
    return {
      ok: false,
      response: jsonNoStore(
        { error: "Session invalidated or locked on another device" },
        { status: 401 }
      ),
    };
  }

  return { ok: true, participant, session };
}

/**
 * Fetches batch lifecycle snapshot via the shared 2-second TTL in-memory cache.
 */
export async function fetchBatchSnapshotCached(
  batchId: number
): Promise<BatchStatusSnapshot | null> {
  return getCachedBatchStatus(batchId, async () => {
    const db = getDb();
    const [batch] = await db
      .select({
        id: batches.id,
        status: batches.status,
        startedAt: batches.startedAt,
        endsAt: batches.endsAt,
        durationSeconds: batches.durationSeconds,
        knowledgeDurationSeconds: batches.knowledgeDurationSeconds,
        title: batches.title,
        subtitle: batches.subtitle,
      })
      .from(batches)
      .where(eq(batches.id, batchId))
      .limit(1);

    return batch ?? null;
  });
}

/**
 * Reads a request body as UTF-8 text while enforcing the hard `SYNC_MAX_BYTES` (64KB) limit.
 */
export async function readLimitedSyncJson(
  request: Request
): Promise<
  | { ok: true; data: unknown }
  | { ok: false; response: NextResponse }
> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > SYNC_MAX_BYTES) {
      return {
        ok: false,
        response: jsonNoStore(
          { error: "Sync payload exceeds 64KB limit" },
          { status: 413 }
        ),
      };
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return {
      ok: false,
      response: jsonNoStore({ error: "Invalid request body" }, { status: 400 }),
    };
  }

  if (Buffer.byteLength(rawText, "utf8") > SYNC_MAX_BYTES) {
    return {
      ok: false,
      response: jsonNoStore(
        { error: "Sync payload exceeds 64KB limit" },
        { status: 413 }
      ),
    };
  }

  try {
    const data: unknown = JSON.parse(rawText);
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: jsonNoStore(
        { error: "Invalid JSON request body" },
        { status: 400 }
      ),
    };
  }
}
