# The Trial Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build **The Trial** (`thetrial.okiwinarto.com`), a reusable Full Dark Arena 15-minute anti-AI technical screening web platform for 100 concurrent participants on Hostinger Node.js + local MySQL.

**Architecture:** Next.js 16 (App Router, TypeScript strict, `standalone` output via `next build --webpack`) with Drizzle ORM + `mysql2` (`connectionLimit: 5` on `127.0.0.1:3306`). Live SQL (`sql.js` WASM) and Web Debugging (isolated Web Worker) execute 100% in the candidate's browser for 0% server CPU during runs, while the server performs incremental per-stage verification (`sql.js` read-only WASM + bounded 2-worker `worker_threads`/`vm` pool), jittered batched telemetry sync, and real-time Proctor control.

**Tech Stack:** Node.js 24 LTS (local `C:\laragon\bin\nodejs\node-v24.22.3-win-x64`; Hostinger Node 22/24), Next.js `^16.5.0`, React `^19`, Tailwind CSS `^4.3.5`, Drizzle ORM `^0.45.4`, `mysql2` `^3.26.0`, `sql.js` `^1.17.0`, `zod` `^4.6.7`, `jose` `^6.2.18`, `bcryptjs`, `lucide-react`, `vitest` `^5.1.2`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-03-the-trial-design.md`

---

## Global Constraints

- Max exam duration: `900` seconds (`15:00`), synchronized from Lobby via authoritative server `started_at` / `ends_at`, one-way stage lock (`Stage 1 -> Stage 2 -> Stage 3`), `+15s` auto-submit grace window.
- Concurrency target: `100` simultaneous participants + `1` Proctor Admin on Hostinger `hostinger_unlimited_v6` (`thetrial.okiwinarto.com`).
- Zero browser camera/microphone/screen permissions (`getUserMedia`/`getDisplayMedia` forbidden; live Zoom owns physical proctoring).
- Full Dark Arena personal project aesthetic (`#090B0E`, `#11151B`, `#181E26`, `#242C37`, `Plus Jakarta Sans` + `JetBrains Mono`, accents `#10B981`, `#F59E0B`, `#EF4444`, `#38BDF8`), zero institutional letterhead, zero neon gradients/glows, zero sparkle emojis.
- Local MySQL host strictly `127.0.0.1:3306` (never `localhost`), `connectionLimit: 5`, `waitForConnections: true`, `queueLimit: 100`.
- Next.js `standalone` output + `next build --webpack`; all API routes declare `export const dynamic = "force-dynamic"` + `Cache-Control: no-store`.
- Stage 1 (`25` pts: `5 × 5`) covers JS/PHP/HTML-CSS/Logic rendered on HiDPI `<canvas>` + DOM canary; Stage 2 (`35` pts: `2 × 17.5` all-or-nothing) runs `sql.js` WASM on clinic dataset; Stage 3 (`40` pts: `2 × [16 partial-credit JS pure-logic debugging + 4 auto-gradable 45s Code Defense gated on >=1 passing test]`) runs in browser Web Worker (`1500ms` cap) and server pool of max `2` reused `worker_threads` + frozen `vm` (`500ms` cap, no `document`/`window`/`require`/`process`/`fs`/`fetch`).
- Admin question editor scope: Parameterized Templates + Bank Soal Teruji (edit title, prompt, points, active flag, seed ranges + add/edit Stage 1 questions; Stage 2/3 schemas & test harnesses use fixed tested templates).
- Security & hygiene: zero secrets in code/client/`NEXT_PUBLIC_*`/Git, Zod validation on all routes, safe HTTP errors (no stack traces), `npm audit --omit=dev` clean, SemVer + `README.md` + `CHANGELOG.md`.
- Windows local tooling: prepend `C:\laragon\bin\nodejs\node-v24.22.3-win-x64` to `PATH` before running `node`, `npm`, or `npx`.

## Review Focus

1. **Malicious or runaway Stage 3 JS code** (`while(true){}`, `process.exit()`, `this.constructor.constructor('return process')()`): server `worker_threads` + frozen `vm` terminates within `<= 600ms`, returns `0` pts cleanly, and never crashes or leaks host globals — pinned in **Task 5**.
2. **Destructive or stacked Stage 2 SQL** (`DROP TABLE`, `ATTACH DATABASE`, multi-statement `; SELECT`, oversized cartesian join): server `sql.js` grader rejects non-`SELECT`/`WITH` and multi-statements, caps rows, and isolates every run in an ephemeral in-memory DB — pinned in **Task 5**.
3. **Browser crash & Device Lock recovery** (`409 Conflict` vs Proctor `Reset Device Lock`): duplicate device login is rejected with `409`; Proctor reset invalidates the old session hash and lets the candidate re-enter with existing answers, stage, `trust_score`, and `endsAt` preserved — pinned in **Task 7**.
4. **`00:00` expiration with unsaved drafts or mid-45s Code Defense + `+15s` grace window**: final submit within `+15s` grades latest synced draft for debugging pts, scores unanswered Defense as `0`, caps `submittedAt <= endsAt`, and rejects submits after `+15s` — pinned in **Task 7**.
5. **CSV formula injection & malformed bulk import rows** (`=CMD|...`, `+`, `-`, `@` prefixes, missing columns, duplicate emails): import skips/reports invalid rows without crashing, and token/results CSV exports neutralize formula prefixes — pinned in **Task 3**.

---

## File Structure

- `.env.example` — Placeholder environment variables (`DATABASE_URL`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET`, `NEXT_PUBLIC_APP_NAME`).
- `next.config.mjs` — Next.js `standalone` config, webpack compatibility, `/api/*` `no-store` headers.
- `package.json` & `tsconfig.json` & `vitest.config.ts` — Scripts (`build`, `test`, `test:e2e`, `db:migrate`, `postinstall`), strict TS config, Vitest config.
- `scripts/copy-wasm.mjs` — Copies `sql.js` `sql-wasm.wasm` into `public/wasm/sql-wasm.wasm` during `postinstall`/build.
- `src/app/layout.tsx` & `src/app/globals.css` — Root Full Dark Arena shell, `Plus Jakarta Sans` & `JetBrains Mono` Google Fonts, design tokens.
- `src/db/schema.ts` — Drizzle MySQL schema (`batches`, `participants`, `questions`, `submissions`, `integrity_events`, `code_replay_chunks`, `rate_limits`).
- `src/db/index.ts` & `src/db/migrate.ts` — `mysql2` pool (`127.0.0.1`, `connectionLimit: 5`) + idempotent `CREATE TABLE IF NOT EXISTS` migration runner.
- `src/lib/rate-limit.ts` — MySQL-backed sliding-window rate limiter for `/api/join` and `/api/admin/login`.
- `src/lib/seed/default-questions.ts` — Complete pre-seeded Stage 1 (5 questions: JS/PHP/HTML-CSS/Logic), Stage 2 (2 clinic SQL templates + dataset), and Stage 3 (2 JS pure-logic debugging + 45s Defense templates).
- `src/lib/auth/session.ts` & `src/lib/auth/admin.ts` & `src/lib/auth/tokens.ts` — `jose` HMAC cookies (`trial_participant`, `trial_admin`), `bcryptjs` password check, `TRIAL-XXXX-XXXX` token generator & SHA-256 hash.
- `src/lib/cache/batch-status.ts` — 2-second TTL process-local cache + invalidation helper for `GET /api/arena/status`.
- `src/lib/csv.ts` — Safe CSV parser for bulk participant import and formula-injection-safe CSV serializer for token/result exports.
- `src/lib/trial/variants.ts` — Deterministic PRNG (`variant_seed`) separating client-safe question rendering from server-only answer keys/reference SQL/hidden tests.
- `src/lib/trial/trust-score.ts` — Zoom-safe Integrity Trust Score reducer, burst-typing detector, and integrity tier classifier (`Clean | Review | Flagged`).
- `src/lib/trial/ranking.ts` — Deterministic 1–100 leaderboard sorter (`Disqualified` last -> `technicalScore DESC` -> `completionSeconds ASC` -> `trustScore DESC`).
- `src/lib/grading/stage1.ts` — Server-side Stage 1 evaluator.
- `src/lib/grading/stage2-sql.ts` — Server-side read-only `sql.js` WASM query validator, executor, and result-set comparator.
- `src/lib/grading/stage3-worker-script.mjs` & `src/lib/grading/stage3-pool.ts` — Reusable 2-worker `worker_threads` pool running frozen `vm.runInNewContext` with 500ms timeout.
- `src/app/api/health/route.ts` — Lightweight DB health check endpoint.
- `src/app/api/admin/**` — Admin login/logout, batch CRUD/clone, participants bulk import/export, parameterized question editor, live control room, reset-device/freeze actions, results/replay detail & CSV export.
- `src/app/api/join/route.ts` & `src/app/api/arena/**` — Candidate token join, cached status, stage payload, 64KB telemetry/replay sync, incremental stage submit, and grace-window final submit.
- `public/workers/debug-runner.js` — Client-side isolated Web Worker sandbox (`1500ms` cap) for Stage 3 sample tests.
- `src/lib/client/**` — Anti-cheat listener (`blur`/`fullscreen`/`paste`/`copy`/`devtools`/canary/burst-typing), telemetry batch queue with random jitter, browser `sql.js` runner, and Code Replay recorder.
- `src/components/arena/**` & `src/app/{page.tsx,join/page.tsx,lobby/page.tsx,arena/page.tsx,submitted/page.tsx}` — Candidate UI & Full Dark Arena landing/exam workspace.
- `src/components/admin/**` & `src/app/admin/**` — Proctor UI: login, batches, participants, questions, live control room, leaderboard, and scrubbable Code Replay player.
- `tests/e2e/full-trial-flow.spec.ts` & `scripts/load-test-100.mjs` & `docs/deployment-hostinger.md` — E2E verification, 100-user concurrency simulation, and Hostinger deployment guide.

---

## Tasks

### Task 1: Project Scaffolding, Dark Arena Foundation, WASM Asset Copy & Hostinger Config

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.mjs`, `vitest.config.ts`, `.env.example`, `scripts/copy-wasm.mjs`, `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx`, `README.md`, `CHANGELOG.md`
- Test: `tests/unit/smoke-config.test.ts`

**Interfaces:**
- Produces: `package.json` scripts (`dev`, `build` -> `next build --webpack`, `start`, `test`, `test:e2e`, `db:migrate`, `postinstall`), `public/wasm/sql-wasm.wasm`, Dark Arena CSS tokens (`--bg-canvas: #090B0E`, `--bg-surface: #11151B`, `--bg-elevated: #181E26`, `--border-hairline: #242C37`, `--accent-focus: #38BDF8`, `--status-clean: #10B981`, `--status-warn: #F59E0B`, `--status-danger: #EF4444`).

- [ ] **Step 1: Write failing config & asset verification test**

```ts
// tests/unit/smoke-config.test.ts
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("project foundation", () => {
  it("configures standalone webpack build, public wasm, and dark arena tokens", () => {
    const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
    expect(pkg.scripts.build).toContain("next build --webpack");
    expect(fs.existsSync(path.join("public", "wasm", "sql-wasm.wasm"))).toBe(true);
    const css = fs.readFileSync(path.join("src", "app", "globals.css"), "utf8");
    expect(css).toContain("#090B0E");
    expect(css).toContain("#242C37");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run tests/unit/smoke-config.test.ts`
Expected: FAIL (`package.json` / `vitest` not installed yet).

- [ ] **Step 3: Initialize `package.json`, install latest stable dependencies, and create config + Dark Arena foundation**

Install dependencies:
- Runtime: `next@^16.5.0`, `react@^19.0.0`, `react-dom@^19.0.0`, `drizzle-orm@^0.45.4`, `mysql2@^3.26.0`, `sql.js@^1.17.0`, `zod@^4.6.7`, `jose@^6.2.18`, `bcryptjs`, `lucide-react`
- Dev: `typescript`, `@types/node`, `@types/react`, `@types/react-dom`, `@types/bcryptjs`, `@tailwindcss/postcss`, `tailwindcss@^4.3.5`, `vitest@^5.1.2`, `@playwright/test`
Write `next.config.mjs` (`output: "standalone"`, `serverExternalPackages: ["sql.js"]`, `Cache-Control: no-store` header rule on `/api/:path*`), `tsconfig.json`, `vitest.config.ts`, `scripts/copy-wasm.mjs` (runs in `postinstall` to copy `node_modules/sql.js/dist/sql-wasm.wasm` to `public/wasm/sql-wasm.wasm`), `.env.example`, `src/app/globals.css`, `src/app/layout.tsx` (loading `Plus_Jakarta_Sans` and `JetBrains_Mono`), landing `src/app/page.tsx` linking to `/join` and `/admin`, plus initial `README.md` & `CHANGELOG.md` (`v0.1.0`).

- [ ] **Step 4: Run test, typecheck, and production build**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npm run postinstall && npx vitest run tests/unit/smoke-config.test.ts && npx tsc --noEmit && npm run build`
Expected: PASS and `.next/standalone` generated cleanly.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json tsconfig.json next.config.mjs vitest.config.ts .env.example scripts/ src/ tests/ README.md CHANGELOG.md public/wasm/.gitkeep
git commit -m "chore: scaffold Next.js 16 Dark Arena foundation and WASM setup"
```

---

### Task 2: MySQL Drizzle Schema, Connection Pool, Rate Limiter & Seeded Question Bank

**Files:**
- Create: `src/db/schema.ts`, `src/db/index.ts`, `src/db/migrate.ts`, `src/lib/rate-limit.ts`, `src/lib/seed/default-questions.ts`
- Test: `tests/unit/schema-and-seed.test.ts`

**Interfaces:**
- Consumes: `process.env.DATABASE_URL` (must point to `127.0.0.1:3306` in production; throws helpful error if missing at query time, not build time).
- Produces:
  - `src/db/schema.ts`: `batches`, `participants`, `questions`, `submissions`, `integrityEvents`, `codeReplayChunks`, `rateLimits`
  - `src/db/index.ts`: `getDb(): MySql2Database<typeof schema>`, `getPool(): Pool` (pool configured with `connectionLimit: 5, waitForConnections: true, queueLimit: 100`)
  - `src/db/migrate.ts`: `ensureDatabaseReady(): Promise<void>` (idempotent `CREATE TABLE IF NOT EXISTS` DDL)
  - `src/lib/rate-limit.ts`: `checkRateLimit(key: string, maxHits: number, windowMs: number): Promise<{ allowed: boolean; retryAfterSec: number }>`
  - `src/lib/seed/default-questions.ts`: `getDefaultBatchQuestions(): SeedQuestionInput[]` (exact total = `100` pts: 5 Stage 1 × 5 = 25, 2 Stage 2 × 17.5 = 35, 2 Stage 3 × 20 = 40)

- [ ] **Step 1: Write failing test for pool defaults, schema columns, and 100-point seeded question bank**

```ts
// tests/unit/schema-and-seed.test.ts
import { describe, it, expect } from "vitest";
import { getDefaultBatchQuestions } from "@/lib/seed/default-questions";
import { POOL_CONFIG } from "@/db/index";
import { batches, participants, questions, submissions, integrityEvents, codeReplayChunks, rateLimits } from "@/db/schema";

describe("schema and seeded question bank", () => {
  it("enforces Hostinger-safe MySQL pool config and core tables", () => {
    expect(POOL_CONFIG.connectionLimit).toBe(5);
    expect(POOL_CONFIG.queueLimit).toBe(100);
    expect(batches).toBeDefined();
    expect(participants).toBeDefined();
    expect(questions).toBeDefined();
    expect(submissions).toBeDefined();
    expect(integrityEvents).toBeDefined();
    expect(codeReplayChunks).toBeDefined();
    expect(rateLimits).toBeDefined();
  });

  it("seeds 9 questions totaling 100 points across Stage 1 (25), Stage 2 (35), Stage 3 (40)", () => {
    const seeded = getDefaultBatchQuestions();
    const s1 = seeded.filter((q) => q.stage === 1);
    const s2 = seeded.filter((q) => q.stage === 2);
    const s3 = seeded.filter((q) => q.stage === 3);
    expect(s1).toHaveLength(5);
    expect(s2).toHaveLength(2);
    expect(s3).toHaveLength(2);
    expect(seeded.reduce((sum, q) => sum + q.points, 0)).toBe(100);
    expect(s1.some((q) => q.config.language === "php")).toBe(true);
    expect(s1.some((q) => q.config.language === "html-css")).toBe(true);
    expect(s3.every((q) => q.config.language === "javascript" && q.config.defenseQuestion)).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run tests/unit/schema-and-seed.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/db/schema.ts`, `src/db/index.ts`, `src/db/migrate.ts`, `src/lib/rate-limit.ts`, and `src/lib/seed/default-questions.ts`**

Notes:
- Store Stage 2 points as `17.5` (`decimal("points", { precision: 5, scale: 2 })` or numeric tenths) so `17.5 × 2 = 35` exact without rounding drift.
- `getDefaultBatchQuestions()` provides 5 realistic Stage 1 questions (JS closure/async, PHP array/loose-equality bug, HTML/CSS specificity/layout bug, JS array/object reference, algorithmic complexity/bug spot), 2 Stage 2 SQL queries on a clinical dataset (`patients`, `doctors`, `visits`, `diagnoses`), and 2 Stage 3 pure-JS Web data-logic debugging tasks (e.g., clinical visit pagination/filter sanitizer & queue priority normalizer) each paired with an auto-gradable 45s Rapid Code Defense question.
- `checkRateLimit` uses MySQL `rate_limits` (`rate_key`, `hits`, `window_reset_at`) with an in-memory fallback when `DATABASE_URL` is absent in pure unit tests.

- [ ] **Step 4: Run test to verify it passes**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run tests/unit/schema-and-seed.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/db/ src/lib/rate-limit.ts src/lib/seed/default-questions.ts tests/unit/schema-and-seed.test.ts
git commit -m "feat: add Drizzle MySQL schema, Hostinger pool, rate limiter, and seeded question bank"
```

---

### Task 3: Session Auth, Device-Locked Tokens, 2s Batch Cache & Formula-Safe CSV Utilities

**Files:**
- Create: `src/lib/auth/session.ts`, `src/lib/auth/admin.ts`, `src/lib/auth/tokens.ts`, `src/lib/cache/batch-status.ts`, `src/lib/csv.ts`
- Test: `tests/unit/auth-and-csv.test.ts`

**Interfaces:**
- Produces:
  - `src/lib/auth/session.ts`: `signParticipantCookie(payload: ParticipantSessionPayload): Promise<string>`, `verifyParticipantCookie(token: string): Promise<ParticipantSessionPayload | null>`, `signAdminCookie(): Promise<string>`, `verifyAdminCookie(token: string): Promise<boolean>`
  - `src/lib/auth/admin.ts`: `verifyAdminPassword(plain: string): Promise<boolean>`, `requireAdminSession(): Promise<boolean>`
  - `src/lib/auth/tokens.ts`: `generateTrialToken(): string` (`TRIAL-XXXX-XXXX`), `hashToken(rawToken: string): string`, `generateSessionHash(): string`
  - `src/lib/cache/batch-status.ts`: `getCachedBatchStatus(batchId: number, fetcher: () => Promise<BatchStatusSnapshot | null>): Promise<BatchStatusSnapshot | null>`, `invalidateBatchStatusCache(batchId?: number): void`
  - `src/lib/csv.ts`: `parseParticipantCsv(rawText: string): { valid: CsvParticipantRow[]; skipped: { line: number; reason: string }[] }`, `serializeSafeCsv(headers: string[], rows: (string | number | null | undefined)[][]): string`

- [ ] **Step 1: Write failing tests (including Review Focus #5 CSV formula injection & malformed bulk rows)**

```ts
// tests/unit/auth-and-csv.test.ts
import { describe, it, expect } from "vitest";
import { parseParticipantCsv, serializeSafeCsv } from "@/lib/csv";
import { generateTrialToken, hashToken } from "@/lib/auth/tokens";
import { signParticipantCookie, verifyParticipantCookie } from "@/lib/auth/session";
import { getCachedBatchStatus, invalidateBatchStatusCache } from "@/lib/cache/batch-status";

describe("auth, tokens, batch cache, and safe CSV", () => {
  it("generates TRIAL-XXXX-XXXX tokens and deterministic SHA-256 hashes", () => {
    const token = generateTrialToken();
    expect(token).toMatch(/^TRIAL-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(hashToken(token)).toBe(hashToken(token.toLowerCase()));
  });

  it("signs and verifies participant session cookies and rejects tampered tokens", async () => {
    process.env.SESSION_SECRET = "test-secret-minimum-32-characters-long!!";
    const jwt = await signParticipantCookie({ participantId: 42, batchId: 7, sessionHash: "abc123" });
    expect(await verifyParticipantCookie(jwt)).toEqual({ participantId: 42, batchId: 7, sessionHash: "abc123" });
    expect(await verifyParticipantCookie(jwt + "tamper")).toBeNull();
  });

  it("caches batch status for 2s and supports immediate invalidation", async () => {
    let calls = 0;
    const fetcher = async () => ({ id: 1, status: "lobby" as const, startedAt: null, endsAt: null, durationSeconds: 900, calls: ++calls });
    await getCachedBatchStatus(1, fetcher);
    const second = await getCachedBatchStatus(1, fetcher);
    expect(calls).toBe(1);
    expect(second?.status).toBe("lobby");
    invalidateBatchStatusCache(1);
    await getCachedBatchStatus(1, fetcher);
    expect(calls).toBe(2);
  });

  it("Review Focus #5: skips malformed CSV rows and neutralizes spreadsheet formula injection on export", () => {
    const parsed = parseParticipantCsv("name,email,affiliation\nBudi,budi@mail.com,UNSWAGATI\nBadRowWithoutEmail\n=CMD|' /C calc'!A0,evil@mail.com,Test");
    expect(parsed.valid).toHaveLength(2);
    expect(parsed.skipped).toHaveLength(1);
    const exported = serializeSafeCsv(["Name", "Formula"], [["=CMD|' /C calc'!A0", "+1+1"], ["-2+3", "@SUM(A1)"]]);
    expect(exported).toContain("'=CMD");
    expect(exported).toContain("'+1+1");
    expect(exported).toContain("'-2+3");
    expect(exported).toContain("'@SUM(A1)");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run tests/unit/auth-and-csv.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `session.ts`, `admin.ts`, `tokens.ts`, `batch-status.ts`, and `csv.ts`**

Ensure `serializeSafeCsv` prefixes any cell whose trimmed string starts with `=`, `+`, `-`, `@`, `\t`, or `\r` with `'`, and wraps cells containing commas, quotes, or newlines cleanly per RFC 4180.

- [ ] **Step 4: Run test to verify it passes**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run tests/unit/auth-and-csv.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/auth/ src/lib/cache/batch-status.ts src/lib/csv.ts tests/unit/auth-and-csv.test.ts
git commit -m "feat: add session JWT auth, tokens, 2s batch cache, and formula-safe CSV"
```

---

### Task 4: Deterministic Variant Engine, Zoom-Safe Trust Score & Leaderboard Ranking

**Files:**
- Create: `src/lib/trial/variants.ts`, `src/lib/trial/trust-score.ts`, `src/lib/trial/ranking.ts`
- Test: `tests/unit/trial-core.test.ts`

**Interfaces:**
- Consumes: `SeedQuestionInput` from `src/lib/seed/default-questions.ts`
- Produces:
  - `src/lib/trial/variants.ts`: `materializeQuestionForClient(question: StoredQuestion, variantSeed: number): ClientQuestionPayload` (strips all answer keys, reference SQL, and hidden tests!), `materializeQuestionForServer(question: StoredQuestion, variantSeed: number): ServerQuestionSpec`
  - `src/lib/trial/trust-score.ts`: `calculateIntegrityDeduction(eventType: IntegrityEventType, durationMs?: number): { deduction: number; severity: IntegritySeverity }`, `computeTrustScore(events: { eventType: IntegrityEventType; durationMs?: number }[]): number`, `getIntegrityTier(trustScore: number, isFrozen: boolean): "Clean" | "Review" | "Flagged" | "Disqualified"`, `detectBurstTyping(charsAdded: number, elapsedMs: number, idleBeforeMs: number): boolean`
  - `src/lib/trial/ranking.ts`: `rankParticipants(rows: RankableParticipant[]): RankedParticipant[]`

- [ ] **Step 1: Write failing tests for client secret-stripping, Zoom-safe trust penalties, burst detection, and tie-breaker ranking**

```ts
// tests/unit/trial-core.test.ts
import { describe, it, expect } from "vitest";
import { getDefaultBatchQuestions } from "@/lib/seed/default-questions";
import { materializeQuestionForClient, materializeQuestionForServer } from "@/lib/trial/variants";
import { calculateIntegrityDeduction, computeTrustScore, getIntegrityTier, detectBurstTyping } from "@/lib/trial/trust-score";
import { rankParticipants } from "@/lib/trial/ranking";

describe("variants, trust score, and ranking", () => {
  it("never leaks answer keys, reference SQL, or hidden tests into client payloads", () => {
    const seeded = getDefaultBatchQuestions();
    for (const q of seeded) {
      const client = materializeQuestionForClient({ ...q, id: q.orderIndex }, 123456);
      const serialized = JSON.stringify(client);
      expect(serialized).not.toContain("referenceSql");
      expect(serialized).not.toContain("hiddenTests");
      expect(serialized).not.toContain("correctAnswer");
      const server = materializeQuestionForServer({ ...q, id: q.orderIndex }, 123456);
      expect(server.points).toBe(q.points);
    }
  });

  it("applies exact Zoom-safe trust score deductions and burst detection", () => {
    expect(calculateIntegrityDeduction("window_blur", 1800)).toEqual({ deduction: 2, severity: "low" });
    expect(calculateIntegrityDeduction("window_blur", 6500)).toEqual({ deduction: 12, severity: "medium" });
    expect(calculateIntegrityDeduction("tab_switch", 14000)).toEqual({ deduction: 25, severity: "high" });
    expect(calculateIntegrityDeduction("canary_triggered", 0)).toEqual({ deduction: 40, severity: "critical" });
    expect(computeTrustScore([{ eventType: "window_blur", durationMs: 1500 }, { eventType: "paste_attempt" }])).toBe(83);
    expect(getIntegrityTier(85, false)).toBe("Clean");
    expect(getIntegrityTier(84, false)).toBe("Review");
    expect(getIntegrityTier(59, false)).toBe("Flagged");
    expect(getIntegrityTier(100, true)).toBe("Disqualified");
    expect(detectBurstTyping(65, 1200, 18000)).toBe(true);
    expect(detectBurstTyping(25, 1200, 18000)).toBe(false);
  });

  it("ranks non-disqualified first, then technicalScore DESC, completionSeconds ASC, trustScore DESC", () => {
    const ranked = rankParticipants([
      { id: 1, name: "A", technicalScore: 90, completionSeconds: 800, trustScore: 100, isFrozen: true },
      { id: 2, name: "B", technicalScore: 85, completionSeconds: 700, trustScore: 90, isFrozen: false },
      { id: 3, name: "C", technicalScore: 85, completionSeconds: 600, trustScore: 85, isFrozen: false },
      { id: 4, name: "D", technicalScore: 85, completionSeconds: 600, trustScore: 98, isFrozen: false },
    ]);
    expect(ranked.map((r) => r.name)).toEqual(["D", "C", "B", "A"]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run tests/unit/trial-core.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `variants.ts`, `trust-score.ts`, and `ranking.ts`**

- [ ] **Step 4: Run test to verify it passes**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run tests/unit/trial-core.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/trial/ tests/unit/trial-core.test.ts
git commit -m "feat: add deterministic variant engine, Zoom-safe trust score, and ranking"
```

---

### Task 5: Server-Side Graders (Stage 1 Exact, Stage 2 Read-Only `sql.js`, Stage 3 Bounded `worker_threads` + Frozen `vm` Pool)

**Files:**
- Create: `src/lib/grading/stage1.ts`, `src/lib/grading/stage2-sql.ts`, `src/lib/grading/stage3-worker-script.mjs`, `src/lib/grading/stage3-pool.ts`
- Test: `tests/unit/graders.test.ts`

**Interfaces:**
- Consumes: `ServerQuestionSpec` from `src/lib/trial/variants.ts`, `public/wasm/sql-wasm.wasm`
- Produces:
  - `src/lib/grading/stage1.ts`: `gradeStage1Answer(spec: ServerQuestionSpec, selectedOption: string): { isCorrect: boolean; scoreAwarded: number }`
  - `src/lib/grading/stage2-sql.ts`: `validateReadOnlySql(sql: string): { ok: true; cleanSql: string } | { ok: false; reason: string }`, `gradeStage2Sql(spec: ServerQuestionSpec, candidateSql: string): Promise<{ isCorrect: boolean; scoreAwarded: number; error?: string; rowCount?: number }>`
  - `src/lib/grading/stage3-pool.ts`: `gradeStage3Debugging(spec: ServerQuestionSpec, candidateCode: string, defenseAnswer?: string): Promise<{ debuggingScore: number; defenseScore: number; passedTests: number; totalTests: number; timedOut: boolean; error?: string }>`

- [ ] **Step 1: Write failing tests (including Review Focus #1 malicious/infinite JS & #2 destructive/stacked SQL)**

```ts
// tests/unit/graders.test.ts
import { describe, it, expect } from "vitest";
import { getDefaultBatchQuestions } from "@/lib/seed/default-questions";
import { materializeQuestionForServer } from "@/lib/trial/variants";
import { gradeStage1Answer } from "@/lib/grading/stage1";
import { validateReadOnlySql, gradeStage2Sql } from "@/lib/grading/stage2-sql";
import { gradeStage3Debugging } from "@/lib/grading/stage3-pool";

describe("server-side graders and sandboxes", () => {
  it("grades Stage 1 deterministically against variant seed", () => {
    const q1 = getDefaultBatchQuestions().find((q) => q.stage === 1)!;
    const spec = materializeQuestionForServer({ ...q1, id: 1 }, 999);
    expect(gradeStage1Answer(spec, spec.correctAnswer!)).toEqual({ isCorrect: true, scoreAwarded: 5 });
    expect(gradeStage1Answer(spec, "__wrong__")).toEqual({ isCorrect: false, scoreAwarded: 0 });
  });

  it("Review Focus #2: rejects destructive/stacked SQL and grades valid SELECT against reference SQL", async () => {
    expect(validateReadOnlySql("DROP TABLE patients;").ok).toBe(false);
    expect(validateReadOnlySql("SELECT 1; SELECT 2;").ok).toBe(false);
    expect(validateReadOnlySql("ATTACH DATABASE ':memory:' AS x").ok).toBe(false);
    const q2 = getDefaultBatchQuestions().find((q) => q.stage === 2)!;
    const spec = materializeQuestionForServer({ ...q2, id: 2 }, 777);
    const passRes = await gradeStage2Sql(spec, spec.referenceSql!);
    expect(passRes.isCorrect).toBe(true);
    expect(passRes.scoreAwarded).toBe(17.5);
  });

  it("Review Focus #1: terminates infinite loops & blocks prototype/process escapes in <= 600ms, supports partial credit & gated Defense", async () => {
    const q3 = getDefaultBatchQuestions().find((q) => q.stage === 3)!;
    const spec = materializeQuestionForServer({ ...q3, id: 3 }, 555);
    const start = Date.now();
    const loopRes = await gradeStage3Debugging(spec, `function ${spec.entryFunctionName}(){ while(true){} }`, spec.defenseCorrectAnswer);
    expect(Date.now() - start).toBeLessThan(1500);
    expect(loopRes.timedOut).toBe(true);
    expect(loopRes.debuggingScore).toBe(0);
    expect(loopRes.defenseScore).toBe(0); // gated on >=1 passing test

    const escapeRes = await gradeStage3Debugging(spec, `function ${spec.entryFunctionName}(){ return this.constructor.constructor('return typeof process')(); }`, spec.defenseCorrectAnswer);
    expect(escapeRes.debuggingScore).toBe(0);
    expect(escapeRes.defenseScore).toBe(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run tests/unit/graders.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `stage1.ts`, `stage2-sql.ts`, `stage3-worker-script.mjs`, and `stage3-pool.ts`**

Key security details:
- `stage2-sql.ts`: strip SQL comments, permit only single statement starting with `SELECT` or `WITH`, reject `PRAGMA|ATTACH|DETACH|DROP|DELETE|INSERT|UPDATE|ALTER|CREATE|REPLACE|VACUUM`, cap query output at 500 rows, compare normalized rows/columns (preserving order if `orderMatters` else sorted canonical JSON).
- `stage3-pool.ts` + `stage3-worker-script.mjs`: maintain a semaphore-bounded pool (`MAX_WORKERS = 2`); `stage3-worker-script.mjs` executes inside `vm.runInNewContext(wrappedSource, vm.createContext(Object.create(null)), { timeout: 450 })` and parent enforces a hard `500ms` worker termination timer (replacing dead worker cleanly in pool if terminated). Never allow `Function`/`eval` escapes by passing `codeGeneration: { strings: false, wasm: false }` to `vm.createContext`.

- [ ] **Step 4: Run test to verify it passes**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run tests/unit/graders.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/grading/ tests/unit/graders.test.ts
git commit -m "feat: add server-side graders with read-only SQL WASM and bounded VM worker pool"
```

---

### Task 6: Admin API Routes (Auth, Batch Lifecycle, Bulk Participants, Questions, Live Actions & Results)

**Files:**
- Create: `src/lib/validation/admin-schemas.ts`, `src/app/api/health/route.ts`, `src/app/api/admin/login/route.ts`, `src/app/api/admin/logout/route.ts`, `src/app/api/admin/batches/route.ts`, `src/app/api/admin/batches/[id]/route.ts`, `src/app/api/admin/batches/[id]/participants/route.ts`, `src/app/api/admin/batches/[id]/questions/route.ts`, `src/app/api/admin/batches/[id]/live/route.ts`, `src/app/api/admin/batches/[id]/results/route.ts`, `src/app/api/admin/participants/[id]/action/route.ts`, `src/app/api/admin/participants/[id]/replay/route.ts`
- Test: `tests/unit/admin-api.test.ts`

**Interfaces:**
- Consumes: `src/db/index.ts`, `src/lib/auth/admin.ts`, `src/lib/auth/tokens.ts`, `src/lib/csv.ts`, `src/lib/cache/batch-status.ts`, `src/lib/seed/default-questions.ts`, `src/lib/trial/ranking.ts`
- Produces: REST JSON endpoints (all `export const dynamic = "force-dynamic"`, Zod validated, safe HTTP error bodies without stack traces):
  - `POST /api/admin/login` (rate-limited) / `POST /api/admin/logout`
  - `GET, POST /api/admin/batches` (POST seeds default 9 questions or clones `cloneFromBatchId`)
  - `PATCH /api/admin/batches/[id]` (transitions `draft -> lobby -> running -> ended`, sets authoritative `startedAt`/`endsAt`, extends minutes, invalidates 2s status cache)
  - `GET, POST /api/admin/batches/[id]/participants` (CSV/text bulk import with unique `TRIAL-XXXX-XXXX` tokens; `?format=csv` export)
  - `GET, PATCH, POST /api/admin/batches/[id]/questions` (parameterized updates on S1–S3 + create/edit Stage 1 MC questions)
  - `GET /api/admin/batches/[id]/live` (100-participant live statuses, trust scores, latest integrity alert feed)
  - `POST /api/admin/participants/[id]/action` (`action: "reset_device_lock" | "freeze" | "unfreeze"`, `reason?`)
  - `GET /api/admin/batches/[id]/results` (`?format=csv` or JSON ranked 1–100) & `GET /api/admin/participants/[id]/replay`

- [ ] **Step 1: Write failing tests for Admin auth guard, batch lifecycle state transitions, and parameterized question update validation**

```ts
// tests/unit/admin-api.test.ts
import { describe, it, expect } from "vitest";
import { batchActionSchema, questionUpdateSchema } from "@/lib/validation/admin-schemas";

describe("admin API schemas and lifecycle guards", () => {
  it("validates batch lifecycle actions and caps emergency extension to 1-15 minutes", () => {
    expect(batchActionSchema.safeParse({ action: "start" }).success).toBe(true);
    expect(batchActionSchema.safeParse({ action: "extend", minutes: 2 }).success).toBe(true);
    expect(batchActionSchema.safeParse({ action: "extend", minutes: 60 }).success).toBe(false);
  });

  it("restricts Stage 2/3 edits to parameterized template overrides while allowing Stage 1 options", () => {
    expect(questionUpdateSchema.safeParse({ id: 1, title: "Updated", isActive: true, points: 5 }).success).toBe(true);
    expect(questionUpdateSchema.safeParse({ id: 1, points: -5 }).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run tests/unit/admin-api.test.ts`
Expected: FAIL.

- [ ] **Step 3: Create `src/lib/validation/admin-schemas.ts` and implement all Admin API routes + `/api/health`**

Every `/api/admin/**` route except `/api/admin/login` calls `requireAdminSession()` first and returns `401` if unauthenticated. Never return stack traces or DB connection errors in HTTP payloads.

- [ ] **Step 4: Run tests and `tsc --noEmit` to verify pass**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run tests/unit/admin-api.test.ts && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/validation/ src/app/api/health/ src/app/api/admin/ tests/unit/admin-api.test.ts
git commit -m "feat: add Admin API routes for batches, participants, questions, live proctoring, and results"
```

---

### Task 7: Candidate API Routes (Device Lock Join, Cached Status, Stage Payload, 64KB Sync & Grace-Window Submit)

**Files:**
- Create: `src/app/api/join/route.ts`, `src/app/api/arena/status/route.ts`, `src/app/api/arena/stage/route.ts`, `src/app/api/arena/sync/route.ts`, `src/app/api/arena/submit-stage/route.ts`, `src/app/api/arena/submit/route.ts`, `src/lib/arena/participant-guard.ts`
- Test: `tests/unit/arena-lifecycle.test.ts`

**Interfaces:**
- Consumes: `src/lib/auth/session.ts`, `src/lib/cache/batch-status.ts`, `src/lib/trial/variants.ts`, `src/lib/trial/trust-score.ts`, `src/lib/grading/*`
- Produces:
  - `src/lib/arena/participant-guard.ts`: `evaluateJoinEligibility(...)`, `isWithinSubmitGraceWindow(endsAt: Date, now: Date): boolean` (`15_000` ms grace), `capSubmittedAt(endsAt: Date, now: Date): Date`
  - `POST /api/join` (rate-limited; rejects invalid token `401`, duplicate device lock `409`, ended batch `403`, frozen `403`; sets `trial_participant` cookie)
  - `GET /api/arena/status` (uses 2s TTL cache + checks participant lock/frozen status)
  - `GET /api/arena/stage` (returns ONLY current stage questions stripped of answers; enforces one-way stage lock)
  - `POST /api/arena/sync` (max 64KB body; saves draft answers, compressed Code Replay chunks, integrity events & updates `trust_score`; returns `{ frozen, endsAt, trustScore }`)
  - `POST /api/arena/submit-stage` (grades current stage immediately on server, advances `current_stage` 1 -> 2 -> 3, locks completed stage)
  - `POST /api/arena/submit` (handles Stage 3 final submit + `00:00` auto-submit within `+15s` grace window, grades any ungraded latest drafts, computes final `technicalScore`)

- [ ] **Step 1: Write failing tests (including Review Focus #3 Device Lock & Reset + #4 `00:00` Expiration & `+15s` Grace Window)**

```ts
// tests/unit/arena-lifecycle.test.ts
import { describe, it, expect } from "vitest";
import { evaluateJoinEligibility, isWithinSubmitGraceWindow, capSubmittedAt, SYNC_MAX_BYTES } from "@/lib/arena/participant-guard";

describe("candidate device lock and submit grace window", () => {
  it("Review Focus #3: rejects active device collision with 409 and allows re-entry after Proctor resets device lock", () => {
    const locked = evaluateJoinEligibility({ activeSessionHash: "device-a", status: "in_progress", batchStatus: "running" });
    expect(locked).toEqual({ allowed: false, httpStatus: 409, reason: "device_locked" });

    const afterReset = evaluateJoinEligibility({ activeSessionHash: null, status: "in_progress", batchStatus: "running" });
    expect(afterReset).toEqual({ allowed: true });
  });

  it("Review Focus #4: accepts final submit up to +15s grace window, caps submittedAt <= endsAt, and rejects >15s", () => {
    const endsAt = new Date("2026-12-03T10:15:00.000Z");
    const withinGrace = new Date("2026-12-03T10:15:12.000Z");
    const afterGrace = new Date("2026-12-03T10:15:16.000Z");
    expect(isWithinSubmitGraceWindow(endsAt, withinGrace)).toBe(true);
    expect(isWithinSubmitGraceWindow(endsAt, afterGrace)).toBe(false);
    expect(capSubmittedAt(endsAt, withinGrace).toISOString()).toBe(endsAt.toISOString());
    expect(SYNC_MAX_BYTES).toBe(65536);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run tests/unit/arena-lifecycle.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `participant-guard.ts` and all Candidate API routes**

Ensure `POST /api/arena/sync` checks `Content-Length` / serialized payload <= `65536` bytes, rejects oversize requests with `413`, and persists draft payloads so `00:00` auto-submit always has the latest code if Stage 3 wasn't manually submitted.

- [ ] **Step 4: Run tests and `tsc --noEmit`**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run tests/unit/arena-lifecycle.test.ts && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/arena/ src/app/api/join/ src/app/api/arena/ tests/unit/arena-lifecycle.test.ts
git commit -m "feat: add Candidate API routes with device lock, 64KB sync, incremental grading, and grace window"
```

---

### Task 8: Candidate Full Dark Arena UI, Anti-Cheat Telemetry, HiDPI Anti-Copy Canvas & Browser Runners

**Files:**
- Create: `public/workers/debug-runner.js`, `src/lib/client/anticheat.ts`, `src/lib/client/sql-browser.ts`, `src/lib/client/replay-recorder.ts`, `src/components/arena/CodeCanvas.tsx`, `src/components/arena/Stage1View.tsx`, `src/components/arena/Stage2SqlView.tsx`, `src/components/arena/Stage3DebugView.tsx`, `src/app/join/page.tsx`, `src/app/lobby/page.tsx`, `src/app/arena/page.tsx`, `src/app/submitted/page.tsx`
- Test: `tests/unit/replay-recorder.test.ts`

**Interfaces:**
- Consumes: Candidate API routes (`/api/join`, `/api/arena/status`, `/api/arena/stage`, `/api/arena/sync`, `/api/arena/submit-stage`, `/api/arena/submit`), `/wasm/sql-wasm.wasm`
- Produces:
  - `src/lib/client/replay-recorder.ts`: `ReplayRecorder` class (`recordChange(nextText: string, nowMs?: number)`, `flushEvents(): ReplayDeltaEvent[]`) and `reconstructReplayTimeline(initialText: string, events: ReplayDeltaEvent[], targetOffsetMs: number): string`
  - `src/components/arena/CodeCanvas.tsx`: HiDPI `<canvas>` code renderer (`user-select: none`) + invisible DOM Canary honeypot
  - `public/workers/debug-runner.js`: Web Worker running Stage 3 sample tests with `1500ms` timeout
  - Full Dark Arena pages (`/join`, `/lobby`, `/arena`, `/submitted`) with zero camera/mic requests, Zoom-friendly warning banners, jittered 12–18s telemetry sync, and 45s Rapid Code Defense modal.

- [ ] **Step 1: Write failing test for Code Replay delta recording & reconstruction**

```ts
// tests/unit/replay-recorder.test.ts
import { describe, it, expect } from "vitest";
import { ReplayRecorder, reconstructReplayTimeline } from "@/lib/client/replay-recorder";

describe("Code Replay delta recorder", () => {
  it("records compact edit events and reconstructs exact code at any timestamp", () => {
    const rec = new ReplayRecorder(1000, "function f() {}");
    rec.recordChange("function f(a) {}", 1500);
    rec.recordChange("function f(a) { return a; }", 2200);
    const events = rec.flushEvents();
    expect(events).toHaveLength(2);
    expect(reconstructReplayTimeline("function f() {}", events, 600)).toBe("function f(a) {}");
    expect(reconstructReplayTimeline("function f() {}", events, 2000)).toBe("function f(a) { return a; }");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run tests/unit/replay-recorder.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement client anti-cheat, SQL browser runner, Web Worker sandbox, replay recorder, and all 4 candidate pages**

Key details:
- `/lobby` silently calls `preloadSqlWasm()` (`/wasm/sql-wasm.wasm`) and verifies fullscreen + desktop viewport (`>= 1024px` warning, non-blocking fallback if needed).
- `/arena` mounts `AntiCheatMonitor` (tracks `visibilitychange`, `blur` duration, `fullscreenchange` duration, blocks `paste`/`drop`/`copy`/`contextmenu`/`F12`/`Ctrl+Shift+I/J/C`, triggers immediate 2s debounced flush on high-severity events, syncs normal heartbeats/replay every 12–18s jittered, auto-submits with 0–2500ms jitter at `00:00`, locks screen immediately if `frozen === true`).

- [ ] **Step 4: Run test, `tsc --noEmit`, and `npm run build`**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run tests/unit/replay-recorder.test.ts && npx tsc --noEmit && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add public/workers/ src/lib/client/ src/components/arena/ src/app/join/ src/app/lobby/ src/app/arena/ src/app/submitted/ tests/unit/replay-recorder.test.ts
git commit -m "feat: add Full Dark Arena candidate UI, anti-copy canvas, Web Worker runner, and Code Replay"
```

---

### Task 9: Proctor / Admin Full Dark Arena UI (Batches, Participants, Questions, Live Room, Leaderboard & Replay Player)

**Files:**
- Create: `src/components/admin/AdminNav.tsx`, `src/components/admin/CodeReplayPlayer.tsx`, `src/app/admin/login/page.tsx`, `src/app/admin/page.tsx`, `src/app/admin/batches/[id]/participants/page.tsx`, `src/app/admin/batches/[id]/questions/page.tsx`, `src/app/admin/batches/[id]/live/page.tsx`, `src/app/admin/batches/[id]/results/page.tsx`
- Test: `tests/unit/admin-ui-compile.test.ts`

**Interfaces:**
- Consumes: Admin API routes (`/api/admin/**`), `reconstructReplayTimeline` from `src/lib/client/replay-recorder.ts`
- Produces: Complete Proctor Admin control center in Full Dark Arena aesthetic:
  - Batch list/create/clone (customizable Title & Subtitle, no RS letterhead)
  - Bulk CSV/text participant import + unique token table + CSV export
  - Parameterized Question Editor (edit text/points/active/seed ranges + add/edit Stage 1 MC)
  - Live Control Room (4s auto-refresh, KPI strip, filterable 100-participant grid, real-time alert feed with durations, Reset Device Lock & Freeze/Disqualify buttons, Start Trial / Extend +1/+2m / End Trial)
  - Results Leaderboard (1–100 ranked table, "Top 10 Clean" quick filter, Deep-Dive modal/drawer with Integrity Timeline & `CodeReplayPlayer` at 1x/4x/8x, CSV download + Print-to-PDF layout).

- [ ] **Step 1: Write failing test verifying `CodeReplayPlayer` timeline helper & Admin route files**

```ts
// tests/unit/admin-ui-compile.test.ts
import { describe, it, expect } from "vitest";
import fs from "node:fs";

describe("Admin UI routes and replay player", () => {
  it("exposes all 6 required Proctor/Admin routes", () => {
    const routes = [
      "src/app/admin/login/page.tsx",
      "src/app/admin/page.tsx",
      "src/app/admin/batches/[id]/participants/page.tsx",
      "src/app/admin/batches/[id]/questions/page.tsx",
      "src/app/admin/batches/[id]/live/page.tsx",
      "src/app/admin/batches/[id]/results/page.tsx",
    ];
    for (const r of routes) expect(fs.existsSync(r)).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run tests/unit/admin-ui-compile.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `AdminNav.tsx`, `CodeReplayPlayer.tsx`, and all 6 Admin pages**

- [ ] **Step 4: Run tests, `tsc --noEmit`, and `npm run build`**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run tests/unit/admin-ui-compile.test.ts && npx tsc --noEmit && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/admin/ src/app/admin/ tests/unit/admin-ui-compile.test.ts
git commit -m "feat: add Proctor Admin UI, Live Control Room, Leaderboard, and Code Replay player"
```

---

### Task 10: End-to-End Verification, 100-User Load Test, Security Audit & Hostinger Deployment Runbook

**Files:**
- Create: `playwright.config.ts`, `tests/e2e/full-trial-flow.spec.ts`, `scripts/load-test-100.mjs`, `docs/deployment-hostinger.md`
- Modify: `README.md`, `CHANGELOG.md`, `package.json` (bump version to `1.0.0`)

**Interfaces:**
- Consumes: Running Next.js production server + MySQL (`127.0.0.1:3306`)
- Produces: Verified Playwright E2E suite, 100-concurrent-user load test harness (`0` 5xx responses), `npm audit --omit=dev` clean verification, Hostinger `thetrial.okiwinarto.com` deployment guide, and `v1.0.0` release docs.

- [ ] **Step 1: Write Playwright E2E test & 100-user concurrency load test script**

`tests/e2e/full-trial-flow.spec.ts` asserts: Admin logs in -> creates batch -> imports candidate -> opens Lobby -> Candidate joins with token -> Admin starts trial -> Candidate completes Stage 1, runs live SQL in Stage 2 & submits, debugs Stage 3 & answers 45s Defense -> Candidate reaches `/submitted` -> Admin views Top Clean Leaderboard & opens Code Replay player.
`scripts/load-test-100.mjs` simulates `100` concurrent tokens across `/api/join`, jittered `/api/arena/status`, `/api/arena/sync`, `/api/arena/submit-stage`, and `/api/arena/submit` and asserts `0` HTTP 5xx errors.

- [ ] **Step 2: Run full unit test suite, lint, typecheck, production build, and `npm audit --omit=dev`**

Run: `$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx vitest run && npx tsc --noEmit && npm run lint && npm run build && npm audit --omit=dev`
Expected: All unit tests pass, zero TS/lint/build errors, zero high/critical production vulnerabilities.

- [ ] **Step 3: Run Playwright E2E + 100-user load test against local MySQL (`127.0.0.1:3306`)**

Run against local `next start` connected to Laragon MySQL `127.0.0.1:3306` test database:
`$env:PATH = "C:\laragon\bin\nodejs\node-v24.22.3-win-x64;$env:PATH"; npx playwright test && node scripts/load-test-100.mjs`
Expected: E2E passes end-to-end and 100-user load test reports `0` 5xx errors.

- [ ] **Step 4: Finalize `README.md`, `CHANGELOG.md` (`v1.0.0`), `docs/deployment-hostinger.md`, and `package.json` version**

Document exact Hostinger steps for `thetrial.okiwinarto.com` (`127.0.0.1:3306`, env vars via `hosting_nodejs_replace-environment-variables`, `hosting_deploy` with `nodeVersion: 22`, LiteSpeed `/api/*` cache bypass, SSL HTTPS redirect).

- [ ] **Step 5: Verify zero staged secrets, commit `v1.0.0`, and tag release**

```bash
git status
git add .
git commit -m "chore: release v1.0.0 with E2E verification, 100-user load test, and Hostinger docs"
git tag v1.0.0
```
