# ReceiptVault progress

Keep under 8,000 characters. Older chunk entries go to docs/history/. No secret values.

## Current chunk
Chunk: none
Plan status: none (AWAITING_APPROVAL | APPROVED | IN_PROGRESS)
Plan:

## Completed
Older chunks (C01–C04): see [docs/history/C01-C04.md](history/C01-C04.md).
- **C05 — Receipt upload, duplicates, concurrency test (CORE):** Memory-only `multer` upload (`10 MB` limit, `file-type` magic-byte check for JPG/PNG/WebP, SHA-256 hash), private `storageClient` (Cloudinary `type: 'authenticated'` + `fakeStorage`), `POST /api/intake/image` (pre-hash duplicate check before upload, LLM outside transaction, advisory lock + `SAVEPOINT` fallback on `exp_user_hash_uq`), `GET /api/expenses/:id/proof` (owner-only `Cache-Control: private`), `POST /api/expenses/:id/proof` (attach later without LLM, `409` on duplicate hash), shared-image delete reference check, and `npm run test:concurrency` (50 parallel uploads × 3 rounds).
- **C06 — Image extraction, Add expense screen, voice:** 3 synthetic fixture receipt PNGs + `server/test/image_intake.test.js`, `intakeService` storing `_meta` (`provider`, `model`, `prompt_version`, `latency_ms`) inside `extraction`, `client/src/lib/imageDownscale.js`, `client/src/pages/AddExpensePage.jsx` (chat stream matching `add_expense` design HTML, `logged` Undo/Change, `question` chips/Decide later/custom input, `duplicate` Keep both/Discard/View earlier, `held` Fix now, drag-drop & picker preview/remove, Web Speech API `Speak` with unsupported hint, reading dots, error/offline/session-expired states), and Playwright tests (`add_expense.spec.js`, `responsive.spec.js`, `motion.spec.js`).
- **C07 — Analytics, Dashboard, Budgets and trends (CORE):** `analyticsService.js` & `routes/analytics.js` (`GET /api/analytics/summary`, `/trends`, `/patterns` over `LOGGED` expenses only, `Uncategorized` included, `BigInt` paise math, timezone-safe period/month bounds, zero-filled daily/6-month trends, day-of-week & time-of-day with `unknown`), `DashboardPage.jsx` (period chips, review banner hidden at 0, KPIs, Quick Add posting to `/api/intake/text` -> `/app/add`, category budget bars, 3 latest logged entries), `BudgetsTrendsPage.jsx` (month selector, budget-only filter chips, cumulative SVG daily chart, 6-month vertical bars, day-of-week with highest day highlighted, time-of-day with `Unknown`), live sidebar stats in `AppShell.jsx`, `server/test/analytics.test.js`, and Playwright tests (`dashboard_budgets.spec.js`, `responsive.spec.js`, `motion.spec.js`).

## Decisions and why
- Kept all money aggregation in SQL `numeric(12,2)` and `BigInt` paise in `analyticsService.js` so `budgetRemaining` never uses floating-point arithmetic.
- Included `recentEntries` (top 3 `LOGGED` expenses) in `GET /api/analytics/summary` so `DashboardPage` renders live recent entries without waiting for C08's full `GET /api/expenses` search endpoint.
- Used `window.history.replaceState({}, '')` after consuming `location.state.quickAddReply` in `AddExpensePage.jsx` so browser reload resets the conversation per `U6`.

## Files changed
- `server/src/services/analyticsService.js`, `server/src/routes/analytics.js`, `server/src/app.js`
- `server/test/analytics.test.js`
- `client/src/lib/format.js`, `client/src/pages/DashboardPage.jsx`, `client/src/pages/BudgetsTrendsPage.jsx`, `client/src/components/AppShell.jsx`, `client/src/pages/AddExpensePage.jsx`, `client/src/App.jsx`
- `tests/dashboard_budgets.spec.js`, `tests/responsive.spec.js`, `tests/motion.spec.js`
- `docs/PHASES.md`, `docs/PROGRESS.md`, `docs/history/C01-C04.md`, `docs/interview/C07.md`, `docs/INTERVIEW_NOTES.md`

## Tests and results
- `npm test`: `10 passed (10)`, `61 passed (61)` (`analytics.test.js`: 6, `concurrency.test.js`: 1, `intake_expenses.test.js`: 6, `upload_duplicates.test.js`: 4, `image_intake.test.js`: 4, `categories_budgets.test.js`: 3, `auth.test.js`: 5, `health.test.js`: 4, `rules.test.js`: 18, `llm.test.js`: 10).
- `npm run test:responsive`: `49 passed` across `responsive.spec.js` (`320px`–`1440px` including `/app` and `/app/budgets`), `motion.spec.js` (`rv-rise-fade`, `rv-bar-grow`, `rv-vbar-grow`, `reducedMotion`), `add_expense.spec.js` (6), and `dashboard_budgets.spec.js` (3).
- `npm run lint`: exited 0 (`eslint .`).
- **Manual check pending user confirmation:**
  - (C02) Open `npm run dev`, sign up at `/signup`, verify redirect to `/app` and mobile drawer/sign-out flow.
  - (C06) On `/app/add` with `npm run dev`, upload one synthetic receipt with a real `GEMINI_API_KEY` in `.env` and confirm validated fields or `NEEDS_REVIEW`; verify `Add expense` UI & motion at 1280px and 375px.
  - (C07) Open `/app` and `/app/budgets` with `npm run dev` (alongside `npm run design:preview`) at 1280px and 375px; verify period chips, Quick Add -> `/app/add`, budget bars, charts, and `rv-bar`/`rv-vbar` motion.

## Known bugs
None.

## Blockers
None.

## Env var names (no values)
- `NODE_ENV`, `PORT`, `CLIENT_ORIGIN`, `DATABASE_URL`, `TEST_DATABASE_URL`, `JWT_SECRET`, `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_DAYS`, `MAX_AMOUNT`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GROQ_API_KEY`, `GROQ_MODEL`, `LLM_TIMEOUT_MS`, `CLOUDINARY_URL`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`

## How to run
- `npm run dev` — starts Express API (`:4000`) and Vite client (`:5173`, proxying `/api`).
- `npm test` — runs Vitest server tests against `TEST_DATABASE_URL`.
- `npm run test:concurrency` — runs the 50-parallel-upload × 3-round concurrency suite.
- `npm run test:responsive` — runs Playwright responsive & motion suite.
- `npm run design:preview` — builds `design-preview/*.html` from `docs/design/screens/`.
- `npm run migrate` — applies `docs/schema.sql` to `DATABASE_URL`.
- `npm run lint` — runs ESLint across all workspaces.

## Next chunk
C08 — All expenses and smart search

## Open questions
None.
