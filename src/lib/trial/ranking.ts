import { getIntegrityTier, type IntegrityTier } from "@/lib/trial/trust-score";

export interface RankableParticipant {
  id: number;
  name: string;
  technicalScore: number;
  completionSeconds: number | null;
  trustScore: number;
  isFrozen: boolean;
}

export type RankedParticipant<T extends RankableParticipant = RankableParticipant> = T & {
  rank: number;
  integrityTier: IntegrityTier;
};

function normalizeCompletionSeconds(seconds: number | null | undefined): number {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    return Number.POSITIVE_INFINITY;
  }
  return seconds;
}

/**
 * Ranks participants 1..N without mutating input:
 * 1) Non-disqualified above frozen/disqualified
 * 2) technicalScore DESC
 * 3) completionSeconds ASC (null/incomplete last)
 * 4) trustScore DESC
 * 5) id ASC deterministic tie-breaker
 */
export function rankParticipants<T extends RankableParticipant>(
  rows: readonly T[]
): RankedParticipant<T>[] {
  const sorted = [...rows].sort((a, b) => {
    if (a.isFrozen !== b.isFrozen) {
      return a.isFrozen ? 1 : -1;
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
