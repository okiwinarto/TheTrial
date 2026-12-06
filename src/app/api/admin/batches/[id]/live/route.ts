import { asc, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db/index";
import { ensureDatabaseReady } from "@/db/migrate";
import { batches, integrityEvents, participants } from "@/db/schema";
import { getIntegrityTier } from "@/lib/trial/trust-score";
import {
  jsonNoStore,
  parsePositiveIntId,
  requireAdminOrUnauthorized,
  safeServerError,
} from "@/lib/api/http";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Returns Live Proctor Control Room snapshot: batch timer state, KPI summary,
 * 100-participant live statuses/trust scores, and latest integrity alert feed.
 */
export async function GET(_request: Request, context: RouteContext) {
  const authError = await requireAdminOrUnauthorized();
  if (authError) return authError;

  const { id } = await context.params;
  const batchId = parsePositiveIntId(id);
  if (!batchId) {
    return jsonNoStore({ error: "Invalid batch ID" }, { status: 400 });
  }

  try {
    await ensureDatabaseReady();
    const db = getDb();

    const [batch] = await db
      .select()
      .from(batches)
      .where(eq(batches.id, batchId))
      .limit(1);

    if (!batch) {
      return jsonNoStore({ error: "Batch not found" }, { status: 404 });
    }

    const participantRows = await db
      .select({
        id: participants.id,
        name: participants.name,
        email: participants.email,
        affiliation: participants.affiliation,
        status: participants.status,
        currentStage: participants.currentStage,
        technicalScore: participants.technicalScore,
        knowledgeScore: participants.knowledgeScore,
        trustScore: participants.trustScore,
        disqualifiedReason: participants.disqualifiedReason,
        startedAt: participants.startedAt,
        submittedAt: participants.submittedAt,
        lastSeenAt: participants.lastSeenAt,
        activeSessionHash: participants.activeSessionHash,
      })
      .from(participants)
      .where(eq(participants.batchId, batchId))
      .orderBy(asc(participants.id));

    const violationCounts = await db
      .select({
        participantId: integrityEvents.participantId,
        count: sql<number>`COUNT(*)`,
      })
      .from(integrityEvents)
      .where(eq(integrityEvents.batchId, batchId))
      .groupBy(integrityEvents.participantId);

    const violationMap = new Map(
      violationCounts.map((row) => [row.participantId, Number(row.count)])
    );

    const alerts = await db
      .select({
        id: integrityEvents.id,
        participantId: integrityEvents.participantId,
        participantName: participants.name,
        participantEmail: participants.email,
        eventType: integrityEvents.eventType,
        severity: integrityEvents.severity,
        durationMs: integrityEvents.durationMs,
        deduction: integrityEvents.deduction,
        metadataJson: integrityEvents.metadataJson,
        createdAt: integrityEvents.createdAt,
      })
      .from(integrityEvents)
      .innerJoin(participants, eq(integrityEvents.participantId, participants.id))
      .where(eq(integrityEvents.batchId, batchId))
      .orderBy(desc(integrityEvents.createdAt), desc(integrityEvents.id))
      .limit(100);

    const kpis = {
      total: participantRows.length,
      notJoined: 0,
      lobby: 0,
      inProgress: 0,
      submitted: 0,
      frozen: 0,
      cleanCount: 0,
      reviewCount: 0,
      flaggedCount: 0,
      disqualifiedCount: 0,
      stageCounts: {
        stage0: 0,
        stage1: 0,
        stage2: 0,
        stage3: 0,
      },
    };

    const enrichedParticipants = participantRows.map(({ activeSessionHash, ...row }) => {
      const isFrozen = row.status === "frozen";
      const integrityTier = getIntegrityTier(row.trustScore, isFrozen);

      if (row.status === "not_joined") kpis.notJoined += 1;
      else if (row.status === "lobby") kpis.lobby += 1;
      else if (row.status === "in_progress") {
        kpis.inProgress += 1;
        if (row.currentStage === 0) kpis.stageCounts.stage0 += 1;
        else if (row.currentStage === 1) kpis.stageCounts.stage1 += 1;
        else if (row.currentStage === 2) kpis.stageCounts.stage2 += 1;
        else if (row.currentStage === 3) kpis.stageCounts.stage3 += 1;
      } else if (row.status === "submitted") kpis.submitted += 1;
      else if (row.status === "frozen") kpis.frozen += 1;

      if (integrityTier === "Clean") kpis.cleanCount += 1;
      else if (integrityTier === "Review") kpis.reviewCount += 1;
      else if (integrityTier === "Flagged") kpis.flaggedCount += 1;
      else if (integrityTier === "Disqualified") kpis.disqualifiedCount += 1;

      return {
        ...row,
        integrityTier,
        violationCount: violationMap.get(row.id) ?? 0,
        hasActiveSession: Boolean(activeSessionHash),
      };
    });

    return jsonNoStore({
      batch,
      serverNow: new Date().toISOString(),
      kpis,
      participants: enrichedParticipants,
      alerts,
    });
  } catch {
    return safeServerError("Failed to load live control room snapshot");
  }
}
