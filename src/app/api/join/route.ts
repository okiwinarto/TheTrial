import { and, eq, isNull, ne } from "drizzle-orm";
import { getDb } from "@/db/index";
import { ensureDatabaseReady } from "@/db/migrate";
import { batches, participants } from "@/db/schema";
import {
  getClientIp,
  jsonNoStore,
  parseJsonBody,
  safeServerError,
} from "@/lib/api/http";
import {
  evaluateJoinEligibility,
  type JoinDeniedReason,
} from "@/lib/arena/participant-guard";
import {
  getSessionCookieOptions,
  PARTICIPANT_COOKIE_NAME,
  signParticipantCookie,
} from "@/lib/auth/session";
import { generateSessionHash, hashToken } from "@/lib/auth/tokens";
import { checkRateLimit } from "@/lib/rate-limit";
import { joinRequestSchema } from "@/lib/validation/arena-schemas";

export const dynamic = "force-dynamic";

const JOIN_MAX_ATTEMPTS = 20;
const JOIN_WINDOW_MS = 60_000;

const JOIN_DENIED_MESSAGES: Record<JoinDeniedReason, string> = {
  frozen: "Your account has been frozen/disqualified by the Proctor.",
  batch_ended: "This examination batch has already ended.",
  batch_not_open: "This examination batch lobby is not open yet.",
  device_locked:
    "This token is already active on another device. Ask the Proctor to reset your device lock if you crashed.",
  already_submitted: "You have already completed and submitted this examination.",
};

/**
 * Authenticates a candidate access token, enforces single-device lock (`409` on collision),
 * allows crash-recovery re-entry after Proctor lock reset, and sets the HTTP-only participant cookie.
 */
export async function POST(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const rate = await checkRateLimit(
      `join:${clientIp}`,
      JOIN_MAX_ATTEMPTS,
      JOIN_WINDOW_MS
    );
    if (!rate.allowed) {
      return jsonNoStore(
        {
          error: "Too many join attempts. Please wait a moment and try again.",
          retryAfterSec: rate.retryAfterSec,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSec) },
        }
      );
    }

    const parsed = await parseJsonBody(request, joinRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    await ensureDatabaseReady();
    const db = getDb();

    const tokenHash = hashToken(parsed.data.token);
    const [participant] = await db
      .select()
      .from(participants)
      .where(eq(participants.tokenHash, tokenHash))
      .limit(1);

    if (!participant || participant.tokenHash !== tokenHash) {
      return jsonNoStore({ error: "Invalid access token" }, { status: 401 });
    }

    const [batch] = await db
      .select()
      .from(batches)
      .where(eq(batches.id, participant.batchId))
      .limit(1);

    if (!batch) {
      return jsonNoStore({ error: "Batch not found" }, { status: 404 });
    }

    const eligibility = evaluateJoinEligibility({
      activeSessionHash: participant.activeSessionHash,
      status: participant.status,
      batchStatus: batch.status,
    });

    if (!eligibility.allowed) {
      return jsonNoStore(
        {
          error: JOIN_DENIED_MESSAGES[eligibility.reason],
          reason: eligibility.reason,
        },
        { status: eligibility.httpStatus }
      );
    }

    const now = new Date();
    const nextStatus =
      batch.status === "running"
        ? "in_progress"
        : participant.status === "not_joined"
          ? "lobby"
          : participant.status;
    const nextStartedAt =
      batch.status === "running"
        ? (participant.startedAt ?? now)
        : participant.startedAt;

    const sessionHash = generateSessionHash();
    const [updateResult] = await db
      .update(participants)
      .set({
        activeSessionHash: sessionHash,
        status: nextStatus,
        startedAt: nextStartedAt,
        lastSeenAt: now,
      })
      .where(
        and(
          eq(participants.id, participant.id),
          isNull(participants.activeSessionHash),
          ne(participants.status, "frozen"),
          ne(participants.status, "submitted")
        )
      );

    if (!updateResult || updateResult.affectedRows === 0) {
      return jsonNoStore(
        {
          error: JOIN_DENIED_MESSAGES.device_locked,
          reason: "device_locked",
        },
        { status: 409 }
      );
    }

    const jwt = await signParticipantCookie({
      participantId: participant.id,
      batchId: batch.id,
      sessionHash,
    });

    const response = jsonNoStore({
      participant: {
        id: participant.id,
        name: participant.name,
        email: participant.email,
        affiliation: participant.affiliation,
        status: nextStatus,
        currentStage: participant.currentStage,
        trustScore: participant.trustScore,
        startedAt: nextStartedAt?.toISOString() ?? null,
      },
      batch: {
        id: batch.id,
        title: batch.title,
        subtitle: batch.subtitle,
        status: batch.status,
        durationSeconds: batch.durationSeconds,
        knowledgeDurationSeconds: batch.knowledgeDurationSeconds,
        startedAt: batch.startedAt?.toISOString() ?? null,
        endsAt: batch.endsAt?.toISOString() ?? null,
      },
      serverNow: now.toISOString(),
    });

    response.cookies.set(
      PARTICIPANT_COOKIE_NAME,
      jwt,
      getSessionCookieOptions(6 * 60 * 60)
    );

    return response;
  } catch {
    return safeServerError("Failed to join examination session");
  }
}
