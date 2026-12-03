# The Trial

A 15-minute (`900s`) anti-AI technical screening platform designed for up to 100 concurrent participants on Hostinger Node.js (`standalone`) and local MySQL (`127.0.0.1:3306`).

## Format (100 Points Total)

1. **Stage 1 — Canvas & Logic (`25 pts`)**: 5 timed questions covering JavaScript, PHP, HTML/CSS, and algorithmic reasoning.
2. **Stage 2 — Live Clinic SQL (`35 pts`)**: 2 operational SQL queries executed in-browser using `sql.js` (SQLite WASM) against a seeded clinic dataset (`patients`, `doctors`, `visits`, `diagnoses`).
3. **Stage 3 — Web Debugging & Defense (`40 pts`)**: 2 pure-logic JavaScript debugging tasks run inside an isolated browser Web Worker, each paired with a 45-second Code Defense prompt.

## Stack

- **Framework**: Next.js 16 (App Router, `output: "standalone"`, `next build --webpack`)
- **Language & Styling**: TypeScript strict, React 19, Tailwind CSS v4 (`Plus Jakarta Sans` + `JetBrains Mono`)
- **Database**: MySQL via `mysql2` (`connectionLimit: 5`, `127.0.0.1:3306`) + Drizzle ORM
- **In-Browser Execution**: `sql.js` WASM (`public/wasm/sql-wasm.wasm`) + Web Worker
- **Testing & Linting**: Vitest, Playwright, ESLint 9 (`eslint-config-next`)

## Setup

1. Copy `.env.example` to `.env` and fill in `DATABASE_URL`, `ADMIN_PASSWORD_HASH`, and `SESSION_SECRET`.
2. Install dependencies (automatically copies `sql-wasm.wasm` to `public/wasm/`):
   ```bash
   npm install
   ```
3. Verify tests, lint, type-check, and standalone build:
   ```bash
   npm test
   npm run lint
   npx tsc --noEmit
   npm run build
   ```

## Scripts

- `npm run dev` — Start local development server
- `npm run build` — Copy WASM asset and build standalone Next.js production bundle (`next build --webpack`)
- `npm start` — Run production server
- `npm run lint` — Run ESLint across workspace
- `npm test` — Run Vitest unit/integration tests
- `npm run test:e2e` — Run Playwright end-to-end tests
- `npm run db:migrate` — Run idempotent MySQL schema setup
- `npm run postinstall` — Copy `node_modules/sql.js/dist/sql-wasm.wasm` into `public/wasm/sql-wasm.wasm`
