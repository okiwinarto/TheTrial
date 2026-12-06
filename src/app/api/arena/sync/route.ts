import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db/index";
import {
  codeReplayChunks,
  integrityEvents,
  participants,
  questions,
  submissions,
} from "@/db/schema";
import { jsonNoStore, safeServerError } from "@/lib/api/http";
import {
  fetchBatchSnapshotCached,
  isWithinSubmitGraceWindow,
  readLimitedSyncJson,
  requireActiveParticipant,
  resolveParticipantActiveTimer,
  toDateOrNull,
  toIsoOrNull,
} from "@/lib/arena/participant-guard";
import { calculateIntegrityDeduction } from "@/lib/trial/trust-score";
import { arenaSyncSchema } from "@/lib/validation/arena-schemas";

export const dynamic = "force-dynamic";

/**
 * Persists jittered draft answers (<= 64KB), deduplicated Code Replay chunks, and
 * server-computed integrity event deductions; returns `{ frozen, endsAt, trustScore }`.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireActiveParticipant(request);
    if (!auth.ok) {
      return auth.response;
    }

    const limited = await readLimitedSyncJson(request);
    if (!limited.ok) {
      return limited.response;
    }

    const parsed = arenaSyncSchema.safeParse(limited.data);
    if (!parsed.success) {
      const issues = parsed.error.issues.slice(0, 8).map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));
      return jsonNoStore(
        { error: issues[0]?.message ?? "Validation failed", issues },
        { status: 400 }
      );
    }

    const { participant } = auth;
    const batchSnapshot = await fetchBatchSnapshotCached(participant.batchId);
    if (!batchSnapshot) {
      return jsonNoStore({ error: "Batch not found" }, { status: 404 });
    }

    const { activeEndsAt } = resolveParticipantActiveTimer(
      participant,
      batchSnapshot
    );
    const endsAtIso = toIsoOrNull(activeEndsAt);

    if (participant.status === "frozen") {
      return jsonNoStore(
        {
          error: "Participant is frozen",
          frozen: true,
          endsAt: endsAtIso,
          trustScore: participant.trustScore,
        },
        { status: 403 }
      );
    }

    if (participant.status === "submitted") {
      return jsonNoStore(
        {
          error: "Examination already submitted",
          frozen: false,
          endsAt: endsAtIso,
          trustScore: participant.trustScore,
        },
        { status: 403 }
      );
    }

    if (
      batchSnapshot.status === "draft" ||
      batchSnapshot.status === "lobby"
    ) {
      return jsonNoStore(
        {
          error: "Examination has not started",
          frozen: false,
          endsAt: endsAtIso,
          trustScore: participant.trustScore,
        },
        { status: 403 }
      );
    }

    const now = new Date();
    const batchEndsAt = toDateOrNull(batchSnapshot.endsAt);
    const hardDeadline =
      participant.currentStage === 0 ? batchEndsAt : (activeEndsAt ?? batchEndsAt);
    if (
      (batchSnapshot.status === "ended" && !hardDeadline) ||
      (hardDeadline && !isWithinSubmitGraceWindow(hardDeadline, now))
    ) {
      return jsonNoStore(
        {
          error: "Examination time has expired",
          frozen: false,
          endsAt: endsAtIso,
          trustScore: participant.trustScore,
        },
        { status: 403 }
      );
    }

    const db = getDb();
    const batchQuestions = await db
      .select({
        id: questions.id,
        stage: questions.stage,
        isActive: questions.isActive,
      })
      .from(questions)
      .where(eq(questions.batchId, participant.batchId));

    const questionById = new Map(batchQuestions.map((q) => [q.id, q]));

    const allowStageDraftWrite =
      !activeEndsAt || isWithinSubmitGraceWindow(activeEndsAt, now);

    for (const draft of parsed.data.drafts) {
      if (!allowStageDraftWrite) {
        continue;
      }
      const q = questionById.get(draft.questionId);
      if (!q || !q.isActive || q.stage !== participant.currentStage) {
        continue;
      }

      await db
        .insert(submissions)
        .values({
          participantId: participant.id,
          questionId: draft.questionId,
          stage: q.stage,
          answerPayloadJson: draft.answerPayload ?? {},
          defenseAnswerJson: draft.defenseAnswer ?? null,
          isCorrect: false,
          scoreAwarded: 0,
          serverVerifiedAt: null,
          submittedAt: now,
        })
        .onDuplicateKeyUpdate({
          set: {
            ...(draft.answerPayload !== undefined
              ? {
                  answerPayloadJson: sql`IF(server_verified_at IS NULL, VALUES(answer_payload_json), answer_payload_json)`,
                }
              : {}),
            ...(draft.defenseAnswer !== undefined
              ? {
                  defenseAnswerJson: sql`IF(server_verified_at IS NULL, VALUES(defense_answer_json), defense_answer_json)`,
                }
              : {}),
            submittedAt: sql`IF(server_verified_at IS NULL, VALUES(submitted_at), submitted_at)`,
          },
        });
    }

    const validReplayChunks = parsed.data.replayChunks.filter((chunk) => {
      const q = questionById.get(chunk.questionId);
      return Boolean(q && q.isActive && (q.stage === 2 || q.stage === 3));
    });

    if (validReplayChunks.length > 0) {
      await db
        .insert(codeReplayChunks)
        .values(
          validReplayChunks.map((chunk) => ({
            participantId: participant.id,
            questionId: chunk.questionId,
            seqIndex: chunk.seqIndex,
            eventsJson: chunk.events,
          }))
        )
        .onDuplicateKeyUpdate({
          set: {
            seqIndex: sql`seq_index`,
          },
        });
    }

    const nextStatus =
      batchSnapshot.status === "running" &&
      (participant.status === "lobby" || participant.status === "not_joined")
        ? "in_progress"
        : participant.status;

    const baseParticipantPatch = {
      lastSeenAt: now,
      status: nextStatus,
      startedAt:
        nextStatus === "in_progress"
          ? (participant.startedAt ?? now)
          : participant.startedAt,
    };

    const participantGuardWhere = and(
      eq(participants.id, participant.id),
      sql`${participants.status} NOT IN ('frozen', 'submitted')`
    );

    let trustScore = participant.trustScore;
    if (parsed.data.integrityEvents.length > 0) {
      trustScore = await db.transaction(async (tx) => {
        // Lock the participant row first so concurrent integrity syncs serialize cleanly
        await tx
          .update(participants)
          .set({ lastSeenAt: now })
          .where(participantGuardWhere);

        await tx.insert(integrityEvents).values(
          parsed.data.integrityEvents.map((ev) => {
            const { deduction, severity } = calculateIntegrityDeduction(
              ev.eventType,
              ev.durationMs
            );
            return {
              participantId: participant.id,
              batchId: participant.batchId,
              eventType: ev.eventType,
              severity,
              durationMs: ev.durationMs,
              deduction,
              metadataJson: ev.metadata ?? null,
            };
          })
        );

        await tx
          .update(participants)
          .set({
            ...baseParticipantPatch,
            trustScore: sql`GREATEST(0, LEAST(100, 100 - COALESCE((SELECT SUM(${integrityEvents.deduction}) FROM ${integrityEvents} WHERE ${integrityEvents.participantId} = ${participant.id}), 0)))`,
          })
          .where(participantGuardWhere);

        const [updatedRow] = await tx
          .select({ trustScore: participants.trustScore })
          .from(participants)
          .where(eq(participants.id, participant.id))
          .limit(1);

        return Number(updatedRow?.trustScore ?? participant.trustScore);
      });
    } else {
      await db
        .update(participants)
        .set(baseParticipantPatch)
        .where(participantGuardWhere);
    }

    return jsonNoStore({
      frozen: false,
      endsAt: endsAtIso,
      trustScore,
    });
  } catch {
    return safeServerError("Failed to sync examination state");
  }
}
