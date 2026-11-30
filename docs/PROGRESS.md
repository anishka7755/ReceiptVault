# ReceiptVault progress

Keep under 8,000 characters. Older chunk entries go to docs/history/. No secret values.

## Current chunk
Chunk: none
Plan status: none (AWAITING_APPROVAL | APPROVED | IN_PROGRESS)
Plan:

## Completed
- **C01 — Scaffold, tooling and database:** Monorepo workspaces (`client`, `server`), Vite 8 + React 19 + Tailwind CSS 3.4 (`docs/design/tailwind.config.js`), self-hosted Figtree & Material Symbols, React Router 7, Express 5 + pg 8 pool + migration runner (`docs/schema.sql`), `GET /api/health` reading DB, ESLint 9, Vitest + supertest, `npm run design:preview`, and Playwright responsive test (`320px`–`1440px`).

## Decisions and why
- Used `@vitejs/plugin-react` `^6.0.0` so Vite 8 (`8.4.0`) resolves peer dependencies cleanly without `--legacy-peer-deps`.
- `server/src/db/pool.js` enforces `TEST_DATABASE_URL` in test mode and throws if `TEST_DATABASE_URL === DATABASE_URL`, preventing tests from touching the dev database.
- `server/src/db/migrate.js` tracks applied migrations in `schema_migrations` (`001_initial` from `docs/schema.sql`) inside a transaction so re-runs are idempotent.
- `playwright.config.js` uses `channel: 'chrome'` on local Windows (when not in `CI`) because `cdn.playwright.dev` stalled downloading Chromium on this network; CI still uses bundled Chromium.

## Files changed
- `package.json`, `package-lock.json`, `eslint.config.js`, `playwright.config.js`, `tests/responsive.spec.js`
- `client/package.json`, `client/vite.config.js`, `client/tailwind.config.js`, `client/postcss.config.js`, `client/index.html`, `client/src/styles/index.css`, `client/src/main.jsx`, `client/src/App.jsx`
- `server/package.json`, `server/src/index.js`, `server/src/app.js`, `server/src/routes/health.js`, `server/src/middleware/errors.js`, `server/src/db/pool.js`, `server/src/db/migrate.js`, `server/test/health.test.js`
- `docs/PHASES.md`, `docs/PROGRESS.md`, `docs/interview/C01.md`, `docs/INTERVIEW_NOTES.md`

## Tests and results
- `npm run design:preview`: exited 0; generated all 8 `design-preview/*.html` files.
- `npm run migrate`: exited 0; `Migrations complete: 001_initial` on dev DB.
- `npm test`: `1 passed (1)`, `4 passed (4)` in `server/test/health.test.js` (`GET /api/health`, `TEST_DATABASE_URL !== DATABASE_URL`, all 7 schema tables present, unified 404 error shape).
- `npm run test:responsive`: `24 passed (1.1m)` across `/`, `/signin`, `/signup`, `/app` at `320, 375, 768, 1024, 1280, 1440`px (no horizontal overflow, `h1` visible, touch targets >= 44px at `<= 375px`).
- `npm run lint`: exited 0 (`eslint .`).

## Known bugs
None.

## Blockers
None.

## Env var names (no values)
- `NODE_ENV`, `PORT`, `CLIENT_ORIGIN`, `DATABASE_URL`, `TEST_DATABASE_URL`

## How to run
- `npm run dev` — starts Express API (`:4000`) and Vite client (`:5173`, proxying `/api`).
- `npm test` — runs Vitest server tests against `TEST_DATABASE_URL`.
- `npm run test:responsive` — runs Playwright responsive suite.
- `npm run design:preview` — builds `design-preview/*.html` from `docs/design/screens/`.
- `npm run migrate` — applies `docs/schema.sql` to `DATABASE_URL`.
- `npm run lint` — runs ESLint across all workspaces.

## Next chunk
C02

## Open questions
None.
