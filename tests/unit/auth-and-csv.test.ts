// tests/unit/auth-and-csv.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import bcrypt from "bcryptjs";
import { parseParticipantCsv, serializeSafeCsv } from "@/lib/csv";
import {
  generateTrialToken,
  hashToken,
  generateSessionHash,
} from "@/lib/auth/tokens";
import {
  signParticipantCookie,
  verifyParticipantCookie,
  signAdminCookie,
  verifyAdminCookie,
  PARTICIPANT_COOKIE_NAME,
  ADMIN_COOKIE_NAME,
  getSessionCookieOptions,
} from "@/lib/auth/session";
import { verifyAdminPassword } from "@/lib/auth/admin";
import {
  getCachedBatchStatus,
  invalidateBatchStatusCache,
  BATCH_STATUS_TTL_MS,
  type BatchStatusSnapshot,
} from "@/lib/cache/batch-status";

describe("auth, tokens, batch cache, and safe CSV", () => {
  const originalSessionSecret = process.env.SESSION_SECRET;
  const originalAdminHash = process.env.ADMIN_PASSWORD_HASH;

  beforeEach(() => {
    invalidateBatchStatusCache();
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalSessionSecret === undefined) {
      delete process.env.SESSION_SECRET;
    } else {
      process.env.SESSION_SECRET = originalSessionSecret;
    }
    if (originalAdminHash === undefined) {
      delete process.env.ADMIN_PASSWORD_HASH;
    } else {
      process.env.ADMIN_PASSWORD_HASH = originalAdminHash;
    }
  });

  it("generates TRIAL-XXXX-XXXX tokens and deterministic SHA-256 hashes", () => {
    const token = generateTrialToken();
    expect(token).toMatch(/^TRIAL-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(hashToken(token)).toBe(hashToken(token.toLowerCase()));
    expect(hashToken(`  ${token}  `)).toBe(hashToken(token));
    expect(hashToken(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(generateSessionHash()).toMatch(/^[a-f0-9]{64}$/);
  });

  it("signs and verifies participant session cookies and rejects tampered tokens", async () => {
    process.env.SESSION_SECRET = "test-secret-minimum-32-characters-long!!";
    const jwt = await signParticipantCookie({
      participantId: 42,
      batchId: 7,
      sessionHash: "abc123",
    });
    expect(await verifyParticipantCookie(jwt)).toEqual({
      participantId: 42,
      batchId: 7,
      sessionHash: "abc123",
    });
    expect(await verifyParticipantCookie(jwt + "tamper")).toBeNull();
  });

  it("signs/verifies admin cookies, prevents role confusion, and verifies bcrypt password lazily", async () => {
    delete process.env.SESSION_SECRET;
    delete process.env.ADMIN_PASSWORD_HASH;

    await expect(
      signParticipantCookie({ participantId: 1, batchId: 1, sessionHash: "s1" })
    ).rejects.toThrow(/SESSION_SECRET/);
    await expect(signAdminCookie()).rejects.toThrow(/SESSION_SECRET/);
    expect(await verifyAdminPassword("anything")).toBe(false);

    process.env.SESSION_SECRET = "test-secret-minimum-32-characters-long!!";
    const adminJwt = await signAdminCookie();
    const participantJwt = await signParticipantCookie({
      participantId: 1,
      batchId: 1,
      sessionHash: "s1",
    });

    expect(await verifyAdminCookie(adminJwt)).toBe(true);
    expect(await verifyAdminCookie(participantJwt)).toBe(false);
    expect(await verifyParticipantCookie(adminJwt)).toBeNull();

    process.env.ADMIN_PASSWORD_HASH = bcrypt.hashSync("proctor-secret-123", 4);
    expect(await verifyAdminPassword("proctor-secret-123")).toBe(true);
    expect(await verifyAdminPassword("wrong-password")).toBe(false);

    expect(PARTICIPANT_COOKIE_NAME).toBe("trial_participant");
    expect(ADMIN_COOKIE_NAME).toBe("trial_admin");
    expect(getSessionCookieOptions()).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
  });

  it("caches batch status for 2s and supports immediate invalidation", async () => {
    let calls = 0;
    const fetcher = async (): Promise<BatchStatusSnapshot | null> => ({
      id: 1,
      status: "lobby" as const,
      startedAt: null,
      endsAt: null,
      durationSeconds: 900,
      ...(true ? { calls: ++calls } : {}),
    });
    await getCachedBatchStatus(1, fetcher);
    const second = await getCachedBatchStatus(1, fetcher);
    expect(calls).toBe(1);
    expect(second?.status).toBe("lobby");
    invalidateBatchStatusCache(1);
    await getCachedBatchStatus(1, fetcher);
    expect(calls).toBe(2);
  });

  it("expires batch status cache after 2 seconds", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T10:00:00.000Z"));
    expect(BATCH_STATUS_TTL_MS).toBe(2000);

    let calls = 0;
    const fetcher = async (): Promise<BatchStatusSnapshot> => {
      calls += 1;
      return {
        id: 5,
        status: calls === 1 ? "lobby" : "running",
        startedAt: null,
        endsAt: null,
        durationSeconds: 900,
      };
    };

    const first = await getCachedBatchStatus(5, fetcher);
    expect(first?.status).toBe("lobby");
    vi.advanceTimersByTime(1999);
    const withinTtl = await getCachedBatchStatus(5, fetcher);
    expect(withinTtl?.status).toBe("lobby");
    expect(calls).toBe(1);

    vi.advanceTimersByTime(2);
    const afterTtl = await getCachedBatchStatus(5, fetcher);
    expect(afterTtl?.status).toBe("running");
    expect(calls).toBe(2);
  });

  it("Review Focus #5: skips malformed CSV rows and neutralizes spreadsheet formula injection on export", () => {
    const parsed = parseParticipantCsv(
      "name,email,affiliation\nBudi,budi@mail.com,UNSWAGATI\nBadRowWithoutEmail\n=CMD|' /C calc'!A0,evil@mail.com,Test"
    );
    expect(parsed.valid).toHaveLength(2);
    expect(parsed.skipped).toHaveLength(1);
    expect(parsed.skipped[0]?.line).toBe(3);

    const exported = serializeSafeCsv(
      ["Name", "Formula"],
      [
        ["=CMD|' /C calc'!A0", "+1+1"],
        ["-2+3", "@SUM(A1)"],
      ]
    );
    expect(exported).toContain("'=CMD");
    expect(exported).toContain("'+1+1");
    expect(exported).toContain("'-2+3");
    expect(exported).toContain("'@SUM(A1)");
  });

  it("handles CSV deduplication, headerless input, BOM, and RFC 4180 quoting/tab/CR neutralization", () => {
    const parsed = parseParticipantCsv(
      '\uFEFF"Adi, Jr.", ADI@EXAMPLE.COM , "Lab A" \r\nDuplicate Adi,adi@example.com,Lab B\r\n,noname@example.com,Lab C\r\nBadEmail,not-an-email,Lab D'
    );
    expect(parsed.valid).toEqual([
      { name: "Adi, Jr.", email: "adi@example.com", affiliation: "Lab A" },
    ]);
    expect(parsed.skipped.map((s) => s.line)).toEqual([2, 3, 4]);

    const exported = serializeSafeCsv(
      ["Col1", "Col2", "Col3"],
      [["\tleadingTab", "\rleadingCr", 'say "hello", world']]
    );
    expect(exported).toContain("'\tleadingTab");
    expect(exported).toContain("'\rleadingCr");
    expect(exported).toContain('"say ""hello"", world"');
  });
});
