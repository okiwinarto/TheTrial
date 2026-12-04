# The Trial (`v1.1.0`)

A 15-minute (`900s`) anti-AI technical screening platform in **Bahasa Indonesia (default) + live `ID / EN` toggle**, designed for up to 100 concurrent participants on Hostinger Node.js (`standalone`) and local MySQL (`127.0.0.1:3306`).

## Format (100 Points Total)

1. **Stage 1 — Canvas & Logic (`25 pts`)**: 5 timed questions covering JavaScript, PHP, HTML/CSS, and algorithmic reasoning rendered in an anti-copy DOM canvas with canary traps.
2. **Stage 2 — Live Clinic SQL (`35 pts`)**: 2 operational SQL queries executed in-browser using `sql.js` (SQLite WASM) against a seeded clinic dataset (`patients`, `doctors`, `visits`, `diagnoses`).
3. **Stage 3 — Web Debugging & Defense (`40 pts`)**: 2 pure-logic JavaScript debugging tasks run inside an isolated browser Web Worker (`1500ms` timeout), each paired with a 45-second text-only Rapid Code Defense prompt.

## Stack

- **Framework**: Next.js 16 (App Router, `output: "standalone"`, `next build --webpack`)
- **Language & Styling**: TypeScript strict, React 19, Tailwind CSS v4 (`Plus Jakarta Sans` + `JetBrains Mono`)
- **Database**: MySQL via `mysql2` (`connectionLimit: 5`, `127.0.0.1:3306`, `localhost` normalized to `127.0.0.1`) + Drizzle ORM
- **In-Browser Execution**: `sql.js` WASM (`public/wasm/sql-wasm.wasm`) + Web Worker (`/workers/debug-runner.js`)
- **Server Grading**: Ephemeral `sql.js` WASM SQL grader + bounded Node `vm` worker pool
- **Testing & Linting**: Vitest, Playwright, ESLint 9 (`eslint-config-next`)

## Setup

1. Copy `.env.example` to `.env` and fill in `DATABASE_URL`, `ADMIN_PASSWORD_HASH`, and `SESSION_SECRET`.
2. Install dependencies (automatically copies `sql-wasm.wasm` to `public/wasm/`):
   ```bash
   npm install
   ```
3. Run idempotent MySQL schema migration:
   ```bash
   npm run db:migrate
   ```
4. Verify unit tests, type-check, lint, security audit, and standalone build:
   ```bash
   npm test
   npx tsc --noEmit
   npm run lint
   npm run build
   npm audit --omit=dev
   ```

## Production Standalone Execution

The standalone server runs directly with Node.js (see [`docs/deployment-hostinger.md`](docs/deployment-hostinger.md) for the full `thetrial.okiwinarto.com` Hostinger runbook):

```bash
node .next/standalone/server.js
```

## Verification Suite (E2E & 100-User Load Test)

Against a running production server on `http://127.0.0.1:3099` connected to MySQL (`127.0.0.1:3306`) with `ADMIN_PASSWORD` set in the shell environment:

```bash
npx playwright test
node scripts/load-test-100.mjs
```

- **Playwright E2E** (`tests/e2e/full-trial-flow.spec.ts`): Exercises Admin login, batch creation, candidate import, Lobby readiness & fullscreen handling, Stage 1–3 progression (including live browser `sql.js` & Web Worker + 45s Defense), `/submitted`, Top 10 Clean Leaderboard, and Code Replay drawer.
- **100-User Load Test** (`scripts/load-test-100.mjs`): Concurrently drives 100 simulated candidates through `/api/join`, jittered `/api/arena/status`, `/api/arena/stage`, `/api/arena/sync`, `/api/arena/submit-stage`, and `/api/arena/submit`, asserting `0` HTTP 5xx responses and printing latency (`p95Ms`) and status metrics.

## Scripts

- `npm run dev` — Start local development server
- `npm run build` — Copy WASM asset and build standalone Next.js production bundle (`next build --webpack`)
- `npm start` — Run Next.js production server (`next start`)
- `npm run lint` — Run ESLint across workspace
- `npm test` — Run Vitest unit/integration tests
- `npm run test:e2e` — Run Playwright end-to-end tests
- `npm run db:migrate` — Run idempotent MySQL schema setup
- `npm run postinstall` — Copy `node_modules/sql.js/dist/sql-wasm.wasm` into `public/wasm/sql-wasm.wasm`
