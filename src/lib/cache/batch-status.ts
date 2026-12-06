export const BATCH_STATUS_TTL_MS = 2_000;

export type BatchStatus = "draft" | "lobby" | "running" | "ended";

export interface BatchStatusSnapshot {
  id: number;
  status: BatchStatus;
  startedAt: Date | string | null;
  endsAt: Date | string | null;
  durationSeconds: number;
  knowledgeDurationSeconds?: number;
  title?: string;
  subtitle?: string;
}

interface CacheEntry {
  value: BatchStatusSnapshot | null;
  expiresAt: number;
}

const statusCache = new Map<number, CacheEntry>();
const inFlightFetches = new Map<number, Promise<BatchStatusSnapshot | null>>();
const batchGenerations = new Map<number, number>();
let globalGeneration = 0;

function getGeneration(batchId: number): number {
  return globalGeneration + (batchGenerations.get(batchId) ?? 0);
}

/**
 * Returns a batch status snapshot cached in memory for up to 2 seconds, deduplicating
 * concurrent origin fetches while respecting immediate invalidations.
 */
export async function getCachedBatchStatus(
  batchId: number,
  fetcher: () => Promise<BatchStatusSnapshot | null>
): Promise<BatchStatusSnapshot | null> {
  const now = Date.now();
  const cached = statusCache.get(batchId);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const existingFetch = inFlightFetches.get(batchId);
  if (existingFetch) {
    return existingFetch;
  }

  const startGeneration = getGeneration(batchId);
  const fetchPromise = fetcher()
    .then((result) => {
      if (getGeneration(batchId) === startGeneration) {
        statusCache.set(batchId, {
          value: result,
          expiresAt: Date.now() + BATCH_STATUS_TTL_MS,
        });
      }
      return result;
    })
    .finally(() => {
      if (inFlightFetches.get(batchId) === fetchPromise) {
        inFlightFetches.delete(batchId);
      }
    });

  inFlightFetches.set(batchId, fetchPromise);
  return fetchPromise;
}

/**
 * Immediately clears cached batch status for a specific batch or for all batches.
 */
export function invalidateBatchStatusCache(batchId?: number): void {
  if (batchId === undefined) {
    statusCache.clear();
    inFlightFetches.clear();
    batchGenerations.clear();
    globalGeneration += 1;
    return;
  }

  statusCache.delete(batchId);
  inFlightFetches.delete(batchId);
  batchGenerations.set(batchId, (batchGenerations.get(batchId) ?? 0) + 1);
}
