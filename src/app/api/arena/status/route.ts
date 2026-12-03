import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/index";
import { participants } from "@/db/schema";
import { jsonNoStore, safeServerError } from "@/lib/api/http";
import {
  fetchBatchSnapshotCached,
  requireActiveParticipant,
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

    const { participant } = auth;
    const batchSnapshot = await fetchBatchSnapshotCached(participant.batchId);
    if (!batchSnapshot) {
      return jsonNoStore({ error: "Batch not found" }, { status: 404 });
    }

    const now = new Date();
    let effectiveStatus = participant.status;
    let effectiveStartedAt = participant.startedAt;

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
        effectiveStatus = "in_progress";
        effectiveStartedAt = startedAt;
      }
    }

    const frozen = effectiveStatus === "frozen";

    return jsonNoStore({
      batchStatus: batchSnapshot.status,
      title: batchSnapshot.title ?? "",
      subtitle: batchSnapshot.subtitle ?? "",
      durationSeconds: batchSnapshot.durationSeconds,
      startedAt: toIsoOrNull(batchSnapshot.startedAt),
      endsAt: toIsoOrNull(batchSnapshot.endsAt),
      serverNow: now.toISOString(),
      frozen,
      participant: {
        id: participant.id,
        name: participant.name,
        status: effectiveStatus,
        currentStage: participant.currentStage,
        trustScore: participant.trustScore,
        disqualifiedReason: frozen ? participant.disqualifiedReason : null,
        startedAt: toIsoOrNull(effectiveStartedAt),
        submittedAt: toIsoOrNull(participant.submittedAt),
      },
    });
  } catch {
    return safeServerError("Failed to fetch arena status");
  }
}
