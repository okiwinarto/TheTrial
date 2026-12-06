# Changelog

All notable changes to **The Trial** are documented in this file following [Semantic Versioning](https://semver.org/).

## [1.3.1] - 2026-12-06

### Added
- **Mandatory Anti-Skip Briefing Video Gate on `/join` (`src/lib/briefing.ts`, `src/components/join/BriefingVideoGate.tsx`, `src/app/join/page.tsx`):**
  - Embeds the official briefing & walkthrough video (`https://youtu.be/dggvq98zu7Y`) via YouTube IFrame Player API directly above the candidate access token form.
  - Locks `#candidate-token` and form submission until the video is watched sequentially to completion (clamping forward skips beyond `+2.5s`, capping playback speed at `1.25x`, and persisting completion in `localStorage` under `thetrial_briefing_completed_dggvq98zu7Y` with an optional "Watch Again" toggle).
  - Unit tests in `tests/unit/briefing-gate.test.ts` and `/join` lock/unlock E2E assertions in `tests/e2e/full-trial-flow.spec.ts`.

## [1.3.0] - 2026-12-06

### Added
- **Opening Stage — Workplace & Hospital IT Knowledge Sprint (`stage=0`, displayed as Babak 1 in 4-stage batches):**
  - 20 beginner-friendly, fresh-graduate calibrated MC scenarios (`6` choices `A–F`, `5` pts each = `0–100` Knowledge Score) in `src/lib/seed/knowledge-questions.ts` covering 5 pillars × 4 questions: **Environment & Workflow**, **Tech Stack & AI Trends**, **Mobile App Dev (Flutter/Dart & React Native)**, **Safe Coding**, and **Hospital IT (RME Permenkes 24/2022 & UU PDP No. 27/2022)**.
  - Watermarked anti-copy HiDPI Canvas (`src/components/arena/ScenarioCanvas.tsx`) and 20-question Stage 0 view (`src/components/arena/Stage0KnowledgeView.tsx`) with per-candidate deterministic question ordering (`orderStageQuestionsForCandidate`).
  - Dedicated server-enforced Stage 0 timer (`batches.knowledge_duration_seconds`, default `600s` / 10m) with automatic expiry advance into a full technical timer (`participants.tech_started_at`, `participants.tech_ends_at`, default `1500s` / 25m).
  - Non-destructive `INFORMATION_SCHEMA` additive MySQL column migration in `src/db/migrate.ts` (`knowledge_duration_seconds`, `knowledge_score`, `tech_started_at`, `tech_ends_at`).
  - Default preset `intern_4stage_rs_v3` (32 questions · 10m + 25m), `70% Technical + 30% Knowledge` weighted ranking in `src/lib/trial/ranking.ts`, and sort switcher + score columns in `/admin/batches/[id]/results` & CSV exports.

### Changed
- Updated `/`, `/lobby`, `/arena`, `/admin`, `/admin/batches/[id]/questions`, and `/admin/batches/[id]/live` to support both 4-stage batches and legacy 3-stage batches (`intern_fullstack_ai_v2`, `legacy_clinic_v1`) with zero breaking changes.
- Updated unit tests (`schema-and-seed`, `trial-core`, `admin-api`, `arena-lifecycle`), Playwright E2E flow (`tests/e2e/full-trial-flow.spec.ts`), `README.md`, and `package.json` to `1.3.0`.

## [1.2.1] - 2026-12-04

### Added
- Dark Arena shield + code (`< >`) browser tab favicon (`src/app/icon.svg`, `src/app/favicon.ico`) and Apple Touch icon (`src/app/apple-icon.png`).

## [1.2.0] - 2026-12-04

### Added
- New default 12-question (`100 pts`, `25 min / 1500s`) IT Programmer Intern Fullstack & Vibe Coding/AI question bank (`getInternFullstackAiQuestions` / preset `intern_fullstack_ai_v2` in `src/lib/seed/default-questions.ts`):
  - **Stage 1 (`35 pts`)**: 7 Canvas MC questions with **6 choices (`A–F`)** covering PHP prepared statements vs SQL injection, frontend `NEXT_PUBLIC_` AI API key leaks, `fetch()` `!res.ok` HTTP handling, PHP `strpos` `0 == false`, CSS `box-sizing: border-box`, vibe-coding security/data hygiene, and numeric form input coercion.
  - **Stage 2 (`30 pts`)**: 3 progressive clinic SQL queries (`10 pts` each) from filtered patient lookups to `JOIN` + `GROUP BY` + `HAVING` and multi-table diagnosis reports.
  - **Stage 3 (`35 pts`)**: 2 Vibe-Coding AI bug-fix tasks (`calculateCartTotal` and `filterAndRankApplicants`, `12.5 pts` debug + `5 pts` 6-choice 45s Rapid Code Defense each).
- Question bank preset selector in the Proctor batch creation form (`src/app/admin/page.tsx` and `POST /api/admin/batches`) keeping the legacy 9-question clinic bank (`legacy_clinic_v1`, 4 options `A–D`, `15 min / 900s`) selectable alongside the new default bank and existing batch cloning.

### Changed
- Extended `ChoiceId`, option shuffling (`src/lib/trial/variants.ts`), API validation schemas (`src/lib/validation/admin-schemas.ts`), Arena draft hydration (`src/app/arena/page.tsx`), Stage 3 defense modal layout (`src/components/arena/Stage3DebugView.tsx`), and the Stage 1 Admin Question Editor/Builder (`src/app/admin/batches/[id]/questions/page.tsx`) to support both 4-choice (`A–D`) and 6-choice (`A–F`) questions seamlessly.
- Updated landing page metadata & stage overview (`src/app/page.tsx`, `src/app/layout.tsx`), unit tests (`tests/unit/schema-and-seed.test.ts`, `trial-core.test.ts`, `graders.test.ts`, `admin-api.test.ts`), Playwright E2E flow (`tests/e2e/full-trial-flow.spec.ts`), `README.md`, and `package.json` to `1.2.0`.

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
