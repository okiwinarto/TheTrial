# Hostinger Deployment Runbook (`thetrial.okiwinarto.com`)

This guide covers building, configuring, and deploying **The Trial (`v1.0.0`)** to Hostinger Node.js shared hosting (`hostinger_unlimited_v6`) at **`https://thetrial.okiwinarto.com`**.

---

## 1. Runtime & Architecture Targets

- **Domain**: `thetrial.okiwinarto.com` (HTTPS enforced)
- **Hosting Plan**: `hostinger_unlimited_v6`
- **Node.js Version**: `22` (`nodeVersion: 22`)
- **Next.js Output**: `output: "standalone"` built with `next build --webpack`
- **Production Entrypoint**: `node .next/standalone/server.js`
- **Database**: Hostinger local MySQL at `127.0.0.1:3306` (`connectionLimit: 5`, `waitForConnections: true`, `queueLimit: 100`)
  - `src/db/index.ts` (`parseMysqlPoolOptions`) automatically normalizes `localhost` (case-insensitive) to `127.0.0.1` so Node.js never resolves `localhost` to IPv6 `::1`.

---

## 2. Pre-Deployment Verification (Local / CI)

Run all quality gates before packaging or deploying:

```powershell
npx vitest run
npx tsc --noEmit
npm run lint
npm run build
npm audit --omit=dev
```

`npm run build` automatically executes `scripts/copy-wasm.mjs` before `next build --webpack` and `scripts/copy-standalone-assets.mjs` afterward to recursively merge the **contents** of `.next/static` into `.next/standalone/.next/static` and `public` into `.next/standalone/public` (preserving traced files with zero `public/public` nesting).

Confirm these paths exist directly (without a nested `public/public` or `static/static` directory):
- `.next/standalone/.next/static/`
- `.next/standalone/public/wasm/sql-wasm.wasm`
- `.next/standalone/public/workers/debug-runner.js`
- `.next/standalone/src/lib/grading/stage2-worker-script.mjs`
- `.next/standalone/src/lib/grading/stage3-worker-script.mjs`

Run live verification against local MySQL (`127.0.0.1:3306`):

```powershell
# Start standalone server on 127.0.0.1:3099
$env:PORT = "3099"
$env:HOSTNAME = "127.0.0.1"
node .next/standalone/server.js

# In another terminal:
npx playwright test
node scripts/load-test-100.mjs
```

---

## 3. MySQL Provisioning on Hostinger

1. In hPanel (**Databases → Management**), create a dedicated MySQL database and user (e.g., `uXXXX_the_trial` and user `uXXXX_trial_app`).
2. Grant `ALL PRIVILEGES` on that database to the user.
3. Construct `DATABASE_URL` using `127.0.0.1:3306` (URL-encode special characters in the password):
   ```text
   mysql://uXXXX_trial_app:YOUR_URL_ENCODED_PASSWORD@127.0.0.1:3306/uXXXX_the_trial
   ```
4. Schema creation (`batches`, `participants`, `questions`, `submissions`, `integrity_events`, `code_replay_chunks`, `rate_limits`) is idempotent:
   - Run `npm run db:migrate` once during provisioning, or allow `ensureDatabaseReady()` to initialize tables automatically on first API call.

---

## 4. Environment Variables (`hosting_nodejs_replace-environment-variables`)

Generate production secrets locally without saving plaintext credentials in Git:

```bash
# Generate 32-byte random hex SESSION_SECRET
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"

# Generate bcrypt hash for Proctor Admin password (never store plaintext ADMIN_PASSWORD in prod env)
node -e "const b=require('bcryptjs'); console.log(b.hashSync('YOUR_STRONG_ADMIN_PASSWORD', 12))"
```

Apply environment variables to the Hostinger Node.js app for `thetrial.okiwinarto.com` via **`hosting_nodejs_replace-environment-variables`** (or hPanel Node.js Environment Variables):

| Variable | Example / Requirement |
| --- | --- |
| `DATABASE_URL` | `mysql://uXXXX_trial_app:...@127.0.0.1:3306/uXXXX_the_trial` |
| `ADMIN_PASSWORD_HASH` | `$2b$12$...` (bcrypt hash only) |
| `SESSION_SECRET` | `>= 32` byte random hex string |
| `NEXT_PUBLIC_APP_NAME` | `The Trial` |

> **Important Build Note (`NODE_ENV`):** Do **not** add `NODE_ENV=production` to Hostinger custom Environment Variables. Hostinger passes custom env vars to `npm install`, which causes `devDependencies` (`tailwindcss`, `@tailwindcss/postcss`, `typescript`) to be skipped and fails `next build`. Next.js sets `NODE_ENV=production` automatically during `next build` and runtime.
>
> **Security Note:** Never set `ADMIN_PASSWORD` (plaintext) in production environment variables, and never expose secrets with `NEXT_PUBLIC_*`.

---

## 5. Build & Deploy (`hosting_deploy`)

1. Ensure `scripts/copy-wasm.mjs` has synced `public/wasm/sql-wasm.wasm` (runs automatically on `postinstall` and `build`).
2. Deploy the project to `thetrial.okiwinarto.com` using **`hosting_deploy`** with:
   - `domain`: `thetrial.okiwinarto.com`
   - `nodeVersion`: `22`
   - Build command: `npm run build`
   - Start command: `node .next/standalone/server.js`
3. `npm run build` automatically runs `scripts/copy-standalone-assets.mjs` to merge `.next/static` and `public` contents into `.next/standalone/` (preserving traced files without creating nested `public/public` directories).

---

## 6. LiteSpeed `/api/*` No-Cache Bypass, Proxy IP & SSL HTTPS Redirect

1. **SSL & HTTPS Redirect:**
   - Enable Let's Encrypt SSL and **Force HTTPS** for `thetrial.okiwinarto.com` in hPanel (`SSL` / `Cloudflare`).
   - Production cookies (`trial_admin`, `trial_participant`) are issued with `HttpOnly`, `SameSite=Lax`, and `Secure` (`NODE_ENV === "production"`), so HTTPS is mandatory.
2. **Proxy Client IP Resolution:**
   - Rate-limited endpoints resolve client IPs via `cf-connecting-ip`, then `x-real-ip`, and finally the rightmost valid `x-forwarded-for` entry appended by the reverse proxy (Cloudflare / LiteSpeed).
2. **LiteSpeed `/api/*` Cache Bypass:**
   - `next.config.mjs` and all route handlers (`jsonNoStore` / `textNoStore`) emit `Cache-Control: no-store, max-age=0` on `/api/:path*`.
   - In hPanel LiteSpeed Cache / `.htaccess` rules for `thetrial.okiwinarto.com`, ensure LiteSpeed does not cache API routes or SSE/polling responses:
     ```apache
     <IfModule LiteSpeed>
       RewriteEngine On
       RewriteCond %{REQUEST_URI} ^/api/ [NC]
       RewriteRule .* - [E=Cache-Control:no-cache]
     </IfModule>
     ```
   - Also keep HTTPS redirect active if not handled upstream:
     ```apache
     RewriteEngine On
     RewriteCond %{HTTPS} !=on
     RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
     ```

---

## 7. Post-Deploy Smoke Check

1. Open `https://thetrial.okiwinarto.com` and verify the landing page renders cleanly.
2. Open `https://thetrial.okiwinarto.com/admin/login`, authenticate with your Proctor password, and create a verification batch.
3. Verify `/api/admin/batches` response headers include `Cache-Control: no-store, max-age=0`.
4. Run a 1-candidate smoke join on `https://thetrial.okiwinarto.com/join` to verify `/lobby` WASM preload (`READY`), `/arena` stages 1–3, and `/submitted` receipt.
