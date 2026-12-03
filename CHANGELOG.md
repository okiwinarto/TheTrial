# Changelog

All notable changes to **The Trial** are documented in this file following [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-03

### Added
- MySQL Drizzle schema, idempotent migration (`src/db/migrate.ts`), Hostinger-safe `mysql2` pool (`src/db/index.ts`), and 9-question (`100 pts`) clinic screening bank (`src/lib/seed/default-questions.ts`).
- Authentication, single-device session locking, formula-safe CSV parsing/export (`src/lib/auth/*`, `src/lib/csv.ts`), deterministic per-candidate variant materialization (`src/lib/trial/variants.ts`), Zoom-safe trust scoring (`src/lib/trial/trust-score.ts`), and MySQL-backed rate limiting (`src/lib/rate-limit.ts`).
- Server-side Stage 1–3 grading services (`src/lib/arena/grading-service.ts`), ephemeral `sql.js` WASM SQL grader, and bounded Node `vm` worker pool (`src/lib/grading/stage3-worker-script.mjs`).
- Full Proctor Admin API & UI (`/admin`, `/admin/login`, `/admin/batches/[id]/participants`, `/admin/batches/[id]/questions`, `/admin/batches/[id]/live`, `/admin/batches/[id]/results`) with 4-second live control room, Top 10 Clean filter, CSV/Print exports, and interactive `1x`/`4x`/`8x` Code Replay player (`src/components/admin/CodeReplayPlayer.tsx`).
- Full Dark Arena Candidate API & UI (`/join`, `/lobby`, `/arena`, `/submitted`) with anti-copy DOM canvas + canary traps (`src/lib/client/anticheat.ts`), browser `sql.js` Stage 2 runner (`src/lib/client/sql-browser.ts`), isolated Web Worker Stage 3 runner + 45s Rapid Code Defense (`src/components/arena/Stage3DebugView.tsx`), and chunked keystroke replay sync (`src/lib/client/replay-recorder.ts`).
- End-to-end Playwright verification suite (`playwright.config.ts`, `tests/e2e/full-trial-flow.spec.ts`) and 100-concurrent-user API load test script (`scripts/load-test-100.mjs`).
- Hostinger `thetrial.okiwinarto.com` (`hostinger_unlimited_v6`, Node 22, `node .next/standalone/server.js`) deployment runbook (`docs/deployment-hostinger.md`) and updated `README.md`.

### Changed
- Normalized `localhost` (case-insensitive) to `127.0.0.1` in `parseMysqlPoolOptions` (`src/db/index.ts`) with unit test coverage in `tests/unit/schema-and-seed.test.ts` to prevent IPv6 `::1` resolution failures on Hostinger.
- Bumped `package.json` version to `1.0.0`.

### Security
- Enforced `Cache-Control: no-store, max-age=0` on `/api/*`, HTTP-only signed JWT cookies (`trial_admin`, `trial_participant`), strict server-side answer key stripping via `materializeQuestionForClient`, 64KB `/api/arena/sync` payload caps, and sanitized error responses.

## [0.1.0] - 2026-12-03

### Added
- Initial Next.js 16 (`output: "standalone"`, `next build --webpack`) project scaffold in `package.json`, `next.config.mjs`, `tsconfig.json`, and `postcss.config.mjs`.
- Automated WASM asset sync script (`scripts/copy-wasm.mjs`) copying `sql-wasm.wasm` into `public/wasm/sql-wasm.wasm` during `postinstall` and `build`, with `public/wasm/.gitkeep` tracked in Git.
- Full Dark Arena design tokens (`#090B0E`, `#11151B`, `#181E26`, `#242C37`, `#10B981`, `#F59E0B`, `#EF4444`, `#38BDF8`) and Google Fonts (`Plus Jakarta Sans`, `JetBrains Mono`) in `src/app/globals.css` and `src/app/layout.tsx`.
- Landing page (`src/app/page.tsx`) summarizing the 3-stage format and linking to `/join` and `/admin`.
- Vitest config (`vitest.config.ts`) with `@/*` path alias, `.env.example`, `README.md`, and smoke foundation test (`tests/unit/smoke-config.test.ts`).
