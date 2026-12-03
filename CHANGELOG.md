# Changelog

All notable changes to **The Trial** are documented in this file following [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-03

### Added
- Initial Next.js 16 (`output: "standalone"`, `next build --webpack`) project scaffold in `package.json`, `next.config.mjs`, `tsconfig.json`, and `postcss.config.mjs`.
- Automated WASM asset sync script (`scripts/copy-wasm.mjs`) copying `sql-wasm.wasm` into `public/wasm/sql-wasm.wasm` during `postinstall` and `build`, with `public/wasm/.gitkeep` tracked in Git.
- Full Dark Arena design tokens (`#090B0E`, `#11151B`, `#181E26`, `#242C37`, `#10B981`, `#F59E0B`, `#EF4444`, `#38BDF8`) and Google Fonts (`Plus Jakarta Sans`, `JetBrains Mono`) in `src/app/globals.css` and `src/app/layout.tsx`.
- Landing page (`src/app/page.tsx`) summarizing the 3-stage format and linking to `/join` and `/admin`.
- Vitest config (`vitest.config.ts`) with `@/*` path alias, `.env.example`, `README.md`, and smoke foundation test (`tests/unit/smoke-config.test.ts`).
