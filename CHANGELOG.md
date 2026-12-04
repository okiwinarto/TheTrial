# Changelog

All notable changes to **The Trial** are documented in this file following [Semantic Versioning](https://semver.org/).

## [1.1.0] - 2026-12-04

### Added
- Bilingual localization framework (`src/lib/i18n/index.ts`, `src/components/i18n/LocaleProvider.tsx`, `src/components/i18n/LanguageToggle.tsx`) defaulting to Bahasa Indonesia (`id`) with live `ID / EN` toggle persisted in `localStorage` (`thetrial_locale`) and synced to `<html lang>`.
- Unit tests in `tests/unit/i18n.test.ts` covering locale normalization, `pickText`, Indonesian/English status & integrity tier labels, and localized anti-cheat notice messages.

### Changed
- Localized all candidate routes (`/`, `/join`, `/lobby`, `/arena`, `/submitted`), Arena stage components (`Stage1View`, `Stage2SqlView`, `Stage3DebugView`, `CodeCanvas`), `AntiCheatMonitor` banner notices, and all Proctor Admin pages (`/admin/login`, `/admin`, `/admin/batches/[id]/participants`, `questions`, `live`, `results`, `AdminNav`, `CodeReplayPlayer`) to Bahasa Indonesia by default with live `ID / EN` switching.
- Updated Playwright E2E flow (`tests/e2e/full-trial-flow.spec.ts`) to verify Indonesian default UI and live `EN` ↔ `ID` toggle switching on `/admin/login`.
- Updated `docs/deployment-hostinger.md` to warn against setting `NODE_ENV=production` in Hostinger custom build environment variables so `devDependencies` (`tailwindcss`, `typescript`) install cleanly.
- Bumped `package.json` version to `1.1.0`.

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
