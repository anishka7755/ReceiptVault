# ReceiptVault progress

Keep under 8,000 characters. Older chunk entries go to docs/history/. No secret values.

## Current chunk
Chunk: none
Plan status: none (AWAITING_APPROVAL | APPROVED | IN_PROGRESS)
Plan:

## Completed
- **C01 — Scaffold, tooling and database:** Monorepo workspaces (`client`, `server`), Vite 8 + React 19 + Tailwind CSS 3.4 (`docs/design/tailwind.config.js`), self-hosted Figtree & Material Symbols, React Router 7, Express 5 + pg 8 pool + migration runner (`docs/schema.sql`), `GET /api/health` reading DB, ESLint 9, Vitest + supertest, `npm run design:preview`, and Playwright responsive test (`320px`–`1440px`).
- **C02 — Auth, app shell, categories and budgets:** JWT access token (15m, in-memory) + rotating SHA-256 `httpOnly` refresh cookie (`rv_refresh` on `/api/auth`), `register`/`login`/`refresh`/`logout`/`me`, 6 seeded default categories (`Food`, `Transport`, `Shopping`, `Bills`, `Education`, `Other`), categories CRUD, budgets `GET`/`PUT` (upsert)/`DELETE`, `AuthPage` (`/signin`, `/signup`) matching `sign_in_sign_up.1of1.html`, `AppShell` (sidebar + mobile drawer with focus trap & Escape) matching `dashboard.1of4.html`, and `motion.css` app animations.

## Decisions and why
- Parsed `rv_refresh` cookie in `authService.js` without adding `cookie-parser`, keeping dependencies minimal.
- Formatted `budgets.month` via `to_char(month, 'YYYY-MM')` in SQL instead of JS `Date.toISOString()`, preventing IST-to-UTC midnight shift (`AGENTS.md` plain-date rule).
- Validated budget limits using `BigInt` paise arithmetic from decimal strings (no floating point).
- In `client/src/lib/api.js`, 401 responses trigger a single deduplicated `POST /api/auth/refresh` and retry the original request.
- Adjusted mobile top-bar padding and `#switch-btn` min-width so `320px` and `375px` viewports have zero horizontal overflow and >=44px touch targets.

## Files changed
- `server/src/app.js`, `server/src/middleware/auth.js`, `server/src/middleware/rateLimit.js`, `server/src/middleware/validate.js`
- `server/src/services/authService.js`, `server/src/services/categoryService.js`, `server/src/services/budgetService.js`
- `server/src/routes/auth.js`, `server/src/routes/categories.js`, `server/src/routes/budgets.js`
- `server/test/auth.test.js`, `server/test/categories_budgets.test.js`
- `client/src/styles/index.css`, `client/src/styles/motion.css`, `client/src/lib/api.js`, `client/src/lib/authContext.jsx`, `client/src/components/ProtectedRoute.jsx`, `client/src/components/AppShell.jsx`, `client/src/pages/AuthPage.jsx`, `client/src/App.jsx`
- `tests/responsive.spec.js`, `tests/motion.spec.js`
- `docs/PHASES.md`, `docs/PROGRESS.md`, `docs/BUGLOG.md`, `docs/interview/C02.md`, `docs/INTERVIEW_NOTES.md`

## Tests and results
- `npm test -- --hookTimeout=30000`: `3 passed (3)`, `12 passed (12)` (`health.test.js`: 4, `auth.test.js`: 5, `categories_budgets.test.js`: 3).
- `npm run test:responsive`: `26 passed (50.0s)` across `/`, `/signin`, `/signup`, `/app` (including mobile drawer open/close at `320px`–`375px` and `MOTION.md` `rv-rise-fade` 700ms / `rv-drawer-slide` 200ms / `reducedMotion: reduce` checks).
- `npm run lint`: exited 0 (`eslint .`).
- **Manual check pending user confirmation:** Open `npm run dev`, sign up at `/signup`, verify redirect to `/app` and mobile drawer/sign-out flow.

## Known bugs
None.

## Blockers
None.

## Env var names (no values)
- `NODE_ENV`, `PORT`, `CLIENT_ORIGIN`, `DATABASE_URL`, `TEST_DATABASE_URL`, `JWT_SECRET`, `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_DAYS`, `MAX_AMOUNT`

## How to run
- `npm run dev` — starts Express API (`:4000`) and Vite client (`:5173`, proxying `/api`).
- `npm test` — runs Vitest server tests against `TEST_DATABASE_URL`.
- `npm run test:responsive` — runs Playwright responsive & motion suite.
- `npm run design:preview` — builds `design-preview/*.html` from `docs/design/screens/`.
- `npm run migrate` — applies `docs/schema.sql` to `DATABASE_URL`.
- `npm run lint` — runs ESLint across all workspaces.

## Next chunk
C03 (CORE — requires plan approval before coding)

## Open questions
None.
