import { getIntegrityTier, type IntegrityTier } from "@/lib/trial/trust-score";

export interface RankableParticipant {
  id: number;
  name: string;
  technicalScore: number;
  knowledgeScore?: number;
  completionSeconds: number | null;
  trustScore: number;
  isFrozen: boolean;
}

export type RankedParticipant<T extends RankableParticipant = RankableParticipant> = T & {
  rank: number;
  knowledgeScore: number;
  finalScore: number;
  integrityTier: IntegrityTier;
};

export interface RankParticipantsOptions {
  hasKnowledgeStage?: boolean;
}

function normalizeCompletionSeconds(seconds: number | null | undefined): number {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    return Number.POSITIVE_INFINITY;
  }
  return seconds;
}

export function computeWeightedFinalScore(
  technicalScore: number,
  knowledgeScore: number,
  hasKnowledgeStage: boolean
): number {
  if (!hasKnowledgeStage) {
    return Number(technicalScore.toFixed(2));
  }
  return Number((0.7 * technicalScore + 0.3 * knowledgeScore).toFixed(2));
}

/**
 * Ranks participants 1..N without mutating input:
 * 1) Non-disqualified above frozen/disqualified
 * 2) finalScore DESC (`70% technical + 30% knowledge` for 4-stage batches, `technicalScore` for 3-stage)
 * 3) technicalScore DESC
 * 4) completionSeconds ASC (null/incomplete last)
 * 5) trustScore DESC
 * 6) id ASC deterministic tie-breaker
 */
export function rankParticipants<T extends RankableParticipant>(
  rows: readonly T[],
  options: RankParticipantsOptions = {}
): RankedParticipant<T>[] {
  const hasKnowledgeStage = Boolean(options.hasKnowledgeStage);
  const enriched = rows.map((row) => {
    const knowledgeScore = Number((row.knowledgeScore ?? 0).toFixed(2));
    const finalScore = computeWeightedFinalScore(
      row.technicalScore,
      knowledgeScore,
      hasKnowledgeStage
    );
    return {
      ...row,
      knowledgeScore,
      finalScore,
    };
  });

  const sorted = [...enriched].sort((a, b) => {
    if (a.isFrozen !== b.isFrozen) {
      return a.isFrozen ? 1 : -1;
    }
    if (b.finalScore !== a.finalScore) {
      return b.finalScore - a.finalScore;
    }
    if (b.technicalScore !== a.technicalScore) {
      return b.technicalScore - a.technicalScore;
    }
    const aTime = normalizeCompletionSeconds(a.completionSeconds);
    const bTime = normalizeCompletionSeconds(b.completionSeconds);
    if (aTime !== bTime) {
      return aTime < bTime ? -1 : 1;
    }
    if (b.trustScore !== a.trustScore) {
      return b.trustScore - a.trustScore;
    }
    return a.id - b.id;
  });

  return sorted.map((row, index) => ({
    ...row,
    rank: index + 1,
    integrityTier: getIntegrityTier(row.trustScore, row.isFrozen),
  }));
}
