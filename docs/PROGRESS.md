# ReceiptVault progress

Keep under 8,000 characters. Older chunk entries go to docs/history/. No secret values.

## Current chunk
Chunk: none
Plan status: none (AWAITING_APPROVAL | APPROVED | IN_PROGRESS)
Plan:

## Completed
Older chunks (C01–C05): see [docs/history/C01-C05.md](history/C01-C05.md).
- **C06 — Image extraction, Add expense screen, voice:** 3 synthetic fixture receipt PNGs + `server/test/image_intake.test.js`, `intakeService` storing `_meta` (`provider`, `model`, `prompt_version`, `latency_ms`) inside `extraction`, `client/src/lib/imageDownscale.js`, `client/src/pages/AddExpensePage.jsx` (chat stream matching `add_expense` design HTML, `logged` Undo/Change, `question` chips/Decide later/custom input, `duplicate` Keep both/Discard/View earlier, `held` Fix now, drag-drop & picker preview/remove, Web Speech API `Speak` with unsupported hint, reading dots, error/offline/session-expired states), and Playwright tests (`add_expense.spec.js`, `responsive.spec.js`, `motion.spec.js`).
- **C07 — Analytics, Dashboard, Budgets and trends (CORE):** `analyticsService.js` & `routes/analytics.js` (`GET /api/analytics/summary`, `/trends`, `/patterns` over `LOGGED` expenses only, `Uncategorized` included, `BigInt` paise math, timezone-safe period/month bounds, zero-filled daily/6-month trends, day-of-week & time-of-day with `unknown`), `DashboardPage.jsx` (period chips, review banner hidden at 0, KPIs, Quick Add posting to `/api/intake/text` -> `/app/add`, category budget bars, 3 latest logged entries), `BudgetsTrendsPage.jsx` (month selector, budget-only filter chips, cumulative SVG daily chart, 6-month vertical bars, day-of-week with highest day highlighted, time-of-day with `Unknown`), live sidebar stats in `AppShell.jsx`, `server/test/analytics.test.js`, and Playwright tests (`dashboard_budgets.spec.js`, `responsive.spec.js`, `motion.spec.js`).
- **C08 — All expenses and smart search:** `rules/searchQuery.js` (pure parser for the whole SEARCH.md table, longest phrase first), `services/searchService.js` + `GET /api/expenses` (parameterized, whitelisted sort, chips, totals, close matches with `word_similarity` ≥ 0.4), `ExpensesPage`, `SearchBox`, `ExpenseList` (table from lg, cards below), `ProofModal` (image only; zoom and history are C09), URL-held filters, recent searches, `npm run seed`. Also fixed two C06/C07 bugs (see BUGLOG).

## Decisions and why
- Owner approved batching consecutive non-CORE chunks (2026-12-18); recorded in CLAUDE.md.
- Cards switch to the table at lg, not md as in the exported HTML: RESPONSIVE.md and DESIGN_SCREENS.md both say lg.
- Newest first puts entries with no date on top, so unfinished entries are not lost on the last page.
- Category words are matched to category ids in JS, so the SQL has no join in its text condition and can use the trigram index.
- The client builds each URL change from `window.location`, because the router's copy can lag and drop one of two quick changes.
- Money stays in SQL `numeric` and `BigInt` paise; amounts typed in search stay strings.

## Files changed
- Server: `rules/searchQuery.js`, `rules/date.js`, `services/searchService.js`, `routes/expenses.js`, `db/seedExpenses.js`, `test/search_query.test.js`, `test/search.test.js`
- Client: `pages/ExpensesPage.jsx`, `components/{SearchBox,ExpenseList,ProofModal,AppShell}.jsx`, `lib/{expenseSearch,api,format}.js`, `lib/authContext.jsx`, `pages/{AddExpensePage,DashboardPage}.jsx`, `App.jsx`
- Other: `scripts/seed.mjs`, `package.json`, `tests/*.spec.js`, `tests/expenses_mocks.js`, `CLAUDE.md`, `.claude/skills/`

## Tests and results
- `npm test`: 12 files, 146 tests passed (C08 adds 45 rule tests and 40 API tests).
- Search speed, 5,000 synthetic rows, 50 mixed searches over HTTP from this machine to the remote test database: p50 192ms, **p95 415ms**, max 790ms. Goal under 500ms: met. An earlier run gave p95 444ms.
- `npm run test:responsive`: 67 passed (C08 adds 10 page tests, 6 widths with chips, recent searches, no results and proof open, and 2 motion tests). The 44px check now rounds sizes, because a running animation can report 43.99.
- `npm run lint`: exited 0.
- **Manual check pending user confirmation:**
  - (C02) Open `npm run dev`, sign up at `/signup`, verify redirect to `/app` and mobile drawer/sign-out flow.
  - (C06) On `/app/add` with `npm run dev`, upload one synthetic receipt with a real `GEMINI_API_KEY` in `.env` and confirm validated fields or `NEEDS_REVIEW`; verify `Add expense` UI & motion at 1280px and 375px.
  - (C07) Open `/app` and `/app/budgets` with `npm run dev` (alongside `npm run design:preview`) at 1280px and 375px; verify period chips, Quick Add -> `/app/add`, budget bars, charts, and `rv-bar`/`rv-vbar` motion.
  - (C08) Run `npm run seed -- <your account email>`, open `/app/expenses` beside `design-preview/all_expenses.html` at 1280px and 375px. Try "tiffin", "over 500 last month", "tifin". Seeded entries have no real image, so View proof shows its error state; use an uploaded receipt to see one.
- **C08 visible differences to approve:** total and logged sum replace "5 of 25 entries" and also show on phones; sort arrow on the active header; "Sort by" select below lg (cards have no headers); the year shows when it is not this year; a note line shows when only the note matched; tighter cells from 1024 to 1279px; CSV button waits for C09; sidebar card keeps the live stats from C07.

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
- `npm run seed -- <account email> [count]` — adds synthetic expenses to that account in `DATABASE_URL`; rerunning replaces only those.
- `npm run lint` — runs ESLint across all workspaces.

## Next chunk
C09 — Proof viewer, review queue, CSV, settings

## Open questions
None.
