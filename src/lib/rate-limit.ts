import crypto from "node:crypto";
import type { RowDataPacket } from "mysql2/promise";
import { getPool } from "@/db/index";
import { ensureDatabaseReady } from "@/db/migrate";

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
}

interface InMemoryBucket {
  hits: number;
  resetAtMs: number;
}

const inMemoryBuckets = new Map<string, InMemoryBucket>();

function normalizeRateKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.length <= 190) return trimmed;
  const digest = crypto.createHash("sha256").update(trimmed).digest("hex");
  return `${trimmed.slice(0, 120)}:${digest}`;
}

export function resetInMemoryRateLimits(): void {
  inMemoryBuckets.clear();
}

function checkInMemoryRateLimit(
  key: string,
  maxHits: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const safeWindowMs = Math.max(1000, windowMs);

  if (maxHits <= 0) {
    return { allowed: false, retryAfterSec: Math.ceil(safeWindowMs / 1000) };
  }

  const existing = inMemoryBuckets.get(key);
  if (!existing || existing.resetAtMs <= now) {
    inMemoryBuckets.set(key, {
      hits: 1,
      resetAtMs: now + safeWindowMs,
    });
    return { allowed: true, retryAfterSec: 0 };
  }

  existing.hits += 1;
  if (existing.hits > maxHits) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((existing.resetAtMs - now) / 1000)
    );
    return { allowed: false, retryAfterSec };
  }

  return { allowed: true, retryAfterSec: 0 };
}

/**
 * Multi-worker-safe rate limiter backed by MySQL `rate_limits` (`rate_key`, `hits`, `window_reset_at`).
 * Automatically falls back to an in-memory store when `DATABASE_URL` is unset (e.g. unit tests).
 */
export async function checkRateLimit(
  key: string,
  maxHits: number,
  windowMs: number
): Promise<RateLimitResult> {
  const normalizedKey = normalizeRateKey(key);
  const safeWindowMs = Math.max(1000, Math.floor(windowMs));

  if (!process.env.DATABASE_URL?.trim()) {
    return checkInMemoryRateLimit(normalizedKey, maxHits, safeWindowMs);
  }

  if (maxHits <= 0) {
    return { allowed: false, retryAfterSec: Math.ceil(safeWindowMs / 1000) };
  }

  await ensureDatabaseReady();
  const pool = getPool();
  const windowMicros = safeWindowMs * 1000;

  await pool.query(
    `INSERT INTO rate_limits (rate_key, hits, window_reset_at)
     VALUES (?, 1, DATE_ADD(NOW(3), INTERVAL ? MICROSECOND))
     ON DUPLICATE KEY UPDATE
       hits = IF(window_reset_at <= NOW(3), 1, hits + 1),
       window_reset_at = IF(window_reset_at <= NOW(3), DATE_ADD(NOW(3), INTERVAL ? MICROSECOND), window_reset_at)`,
    [normalizedKey, windowMicros, windowMicros]
  );

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       hits,
       GREATEST(1, CEIL(TIMESTAMPDIFF(MICROSECOND, NOW(3), window_reset_at) / 1000000)) AS retry_after_sec
     FROM rate_limits
     WHERE rate_key = ?`,
    [normalizedKey]
  );

  const row = rows[0];
  if (!row) {
    return { allowed: true, retryAfterSec: 0 };
  }

  const hits = Number(row.hits);
  const retryAfterSec = Math.max(1, Number(row.retry_after_sec) || 1);

  if (hits > maxHits) {
    return { allowed: false, retryAfterSec };
  }

  return { allowed: true, retryAfterSec: 0 };
}
