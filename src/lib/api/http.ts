import { isIP } from "node:net";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { requireAdminSession } from "@/lib/auth/admin";

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
} as const;

/**
 * Returns a JSON NextResponse with mandatory `Cache-Control: no-store, max-age=0`.
 */
export function jsonNoStore(data: unknown, init?: ResponseInit): NextResponse {
  const headers = new Headers(init?.headers);
  headers.set("Cache-Control", NO_STORE_HEADERS["Cache-Control"]);
  return NextResponse.json(data, {
    ...init,
    headers,
  });
}

/**
 * Returns a plain-text or CSV NextResponse with `Cache-Control: no-store, max-age=0`.
 */
export function textNoStore(
  body: string,
  contentType: string,
  extraHeaders?: Record<string, string>,
  status = 200
): NextResponse {
  const headers = new Headers(extraHeaders);
  headers.set("Content-Type", contentType);
  headers.set("Cache-Control", NO_STORE_HEADERS["Cache-Control"]);
  return new NextResponse(body, { status, headers });
}

/**
 * Enforces Proctor Admin JWT session authentication; returns a 401 NextResponse if unauthenticated.
 */
export async function requireAdminOrUnauthorized(): Promise<NextResponse | null> {
  try {
    const ok = await requireAdminSession();
    if (!ok) {
      return jsonNoStore({ error: "Unauthorized" }, { status: 401 });
    }
    return null;
  } catch {
    return jsonNoStore({ error: "Unauthorized" }, { status: 401 });
  }
}

/**
 * Strictly parses a positive integer route parameter (`[id]`).
 */
export function parsePositiveIntId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) {
    return null;
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

function normalizeValidIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return null;
  return isIP(trimmed) !== 0 ? trimmed : null;
}

/**
 * Extracts a bounded client IP identifier for rate limiting.
 * Prefers single-value trusted proxy headers (`cf-connecting-ip`, `x-real-ip`),
 * then falls back to the rightmost valid `x-forwarded-for` entry (proxy-appended).
 */
export function getClientIp(request: Request): string {
  const cfIp = normalizeValidIp(request.headers.get("cf-connecting-ip"));
  if (cfIp) return cfIp;

  const realIp = normalizeValidIp(request.headers.get("x-real-ip"));
  if (realIp) return realIp;

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",");
    for (let i = parts.length - 1; i >= 0; i--) {
      const candidate = normalizeValidIp(parts[i]);
      if (candidate) return candidate;
    }
  }

  return "unknown";
}

/**
 * Parses JSON request body and validates it with a Zod schema, returning sanitized 400 errors.
 */
export async function parseJsonBody<T>(
  request: Request,
  schema: z.ZodType<T>
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return {
      ok: false,
      response: jsonNoStore({ error: "Invalid JSON request body" }, { status: 400 }),
    };
  }

  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 8).map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    return {
      ok: false,
      response: jsonNoStore(
        {
          error: issues[0]?.message ?? "Validation failed",
          issues,
        },
        { status: 400 }
      ),
    };
  }

  return { ok: true, data: parsed.data };
}

/**
 * Returns a sanitized 500 JSON response without ever leaking stack traces, DB URIs, or env names.
 */
export function safeServerError(fallbackMessage = "Internal server error"): NextResponse {
  return jsonNoStore({ error: fallbackMessage }, { status: 500 });
}
