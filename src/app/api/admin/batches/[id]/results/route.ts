import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db/index";
import { ensureDatabaseReady } from "@/db/migrate";
import { batches, participants } from "@/db/schema";
import { serializeSafeCsv } from "@/lib/csv";
import { rankParticipants } from "@/lib/trial/ranking";
import {
  jsonNoStore,
  parsePositiveIntId,
  requireAdminOrUnauthorized,
  safeServerError,
  textNoStore,
} from "@/lib/api/http";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Returns ranked batch leaderboard (1..N) in JSON or formula-safe CSV (`?format=csv`).
 */
export async function GET(request: Request, context: RouteContext) {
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

    const rows = await db
      .select({
        id: participants.id,
        name: participants.name,
        email: participants.email,
        affiliation: participants.affiliation,
        status: participants.status,
        technicalScore: participants.technicalScore,
        knowledgeScore: participants.knowledgeScore,
        stage1Score: participants.stage1Score,
        stage2Score: participants.stage2Score,
        stage3Score: participants.stage3Score,
        trustScore: participants.trustScore,
        disqualifiedReason: participants.disqualifiedReason,
        startedAt: participants.startedAt,
        submittedAt: participants.submittedAt,
      })
      .from(participants)
      .where(eq(participants.batchId, batchId))
      .orderBy(asc(participants.id));

    const rankable = rows.map((p) => {
      let completionSeconds: number | null = null;
      if (p.submittedAt) {
        const baseline = batch.startedAt ?? p.startedAt;
        if (baseline) {
          completionSeconds = Math.max(
            0,
            Math.round((p.submittedAt.getTime() - baseline.getTime()) / 1000)
          );
        }
      }

      return {
        ...p,
        completionSeconds,
        isFrozen: p.status === "frozen",
      };
    });

    const hasKnowledgeStage = (batch.knowledgeDurationSeconds ?? 0) > 0;
    const leaderboard = rankParticipants(rankable, { hasKnowledgeStage });

    const format = new URL(request.url).searchParams.get("format");
    if (format === "csv") {
      const csv = serializeSafeCsv(
        hasKnowledgeStage
          ? [
              "Rank",
              "Name",
              "Email",
              "Affiliation",
              "Status",
              "IntegrityTier",
              "FinalScore",
              "KnowledgeScore",
              "TechnicalScore",
              "Stage1Score",
              "Stage2Score",
              "Stage3Score",
              "TrustScore",
              "CompletionSeconds",
              "DisqualifiedReason",
            ]
          : [
              "Rank",
              "Name",
              "Email",
              "Affiliation",
              "Status",
              "IntegrityTier",
              "TechnicalScore",
              "Stage1Score",
              "Stage2Score",
              "Stage3Score",
              "TrustScore",
              "CompletionSeconds",
              "DisqualifiedReason",
            ],
        leaderboard.map((row) =>
          hasKnowledgeStage
            ? [
                row.rank,
                row.name,
                row.email,
                row.affiliation,
                row.status,
                row.integrityTier,
                row.finalScore,
                row.knowledgeScore,
                row.technicalScore,
                row.stage1Score,
                row.stage2Score,
                row.stage3Score,
                row.trustScore,
                row.completionSeconds ?? "",
                row.disqualifiedReason ?? "",
              ]
            : [
                row.rank,
                row.name,
                row.email,
                row.affiliation,
                row.status,
                row.integrityTier,
                row.technicalScore,
                row.stage1Score,
                row.stage2Score,
                row.stage3Score,
                row.trustScore,
                row.completionSeconds ?? "",
                row.disqualifiedReason ?? "",
              ]
        )
      );

      return textNoStore(csv, "text/csv; charset=utf-8", {
        "Content-Disposition": `attachment; filename="batch-${batchId}-results.csv"`,
      });
    }

    return jsonNoStore({ batch, leaderboard });
  } catch {
    return safeServerError("Failed to compute batch results");
  }
}
