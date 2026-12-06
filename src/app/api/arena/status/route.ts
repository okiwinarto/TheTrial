import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/index";
import { participants } from "@/db/schema";
import { jsonNoStore, safeServerError } from "@/lib/api/http";
import {
  autoAdvanceExpiredKnowledgeStage,
  fetchBatchSnapshotCached,
  hasKnowledgeStage,
  requireActiveParticipant,
  resolveParticipantActiveTimer,
  toIsoOrNull,
} from "@/lib/arena/participant-guard";

export const dynamic = "force-dynamic";

/**
 * Returns authoritative batch status/timer (from 2s TTL cache) and participant lock/frozen status.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireActiveParticipant(request);
    if (!auth.ok) {
      return auth.response;
    }

    let participant = auth.participant;
    const batchSnapshot = await fetchBatchSnapshotCached(participant.batchId);
    if (!batchSnapshot) {
      return jsonNoStore({ error: "Batch not found" }, { status: 404 });
    }

    const now = new Date();
    if (
      batchSnapshot.status === "running" &&
      (participant.status === "lobby" || participant.status === "not_joined")
    ) {
      const db = getDb();
      const startedAt = participant.startedAt ?? now;
      const [updateResult] = await db
        .update(participants)
        .set({
          status: "in_progress",
          startedAt,
          lastSeenAt: now,
        })
        .where(
          and(
            eq(participants.id, participant.id),
            inArray(participants.status, ["lobby", "not_joined"])
          )
        );
      if (updateResult && updateResult.affectedRows > 0) {
        participant = {
          ...participant,
          status: "in_progress",
          startedAt,
        };
      }
    }

    participant = await autoAdvanceExpiredKnowledgeStage(
      participant,
      batchSnapshot,
      now
    );

    const frozen = participant.status === "frozen";
    const knowledgeEnabled = hasKnowledgeStage(batchSnapshot);
    const { timerScope, activeEndsAt } = resolveParticipantActiveTimer(
      participant,
      batchSnapshot
    );

    return jsonNoStore({
      batchStatus: batchSnapshot.status,
      title: batchSnapshot.title ?? "",
      subtitle: batchSnapshot.subtitle ?? "",
      durationSeconds: batchSnapshot.durationSeconds,
      knowledgeDurationSeconds: batchSnapshot.knowledgeDurationSeconds ?? 0,
      hasKnowledgeStage: knowledgeEnabled,
      timerScope,
      startedAt: toIsoOrNull(batchSnapshot.startedAt),
      endsAt: toIsoOrNull(activeEndsAt),
      batchEndsAt: toIsoOrNull(batchSnapshot.endsAt),
      serverNow: now.toISOString(),
      frozen,
      participant: {
        id: participant.id,
        name: participant.name,
        status: participant.status,
        currentStage: participant.currentStage,
        trustScore: participant.trustScore,
        disqualifiedReason: frozen ? participant.disqualifiedReason : null,
        startedAt: toIsoOrNull(participant.startedAt),
        submittedAt: toIsoOrNull(participant.submittedAt),
      },
    });
  } catch {
    return safeServerError("Failed to fetch arena status");
  }
}
