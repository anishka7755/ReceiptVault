# ReceiptVault progress

Keep under 8,000 characters. Older chunk entries go to docs/history/. No secret values.

## Current chunk
Chunk: none
Plan status: none (AWAITING_APPROVAL | APPROVED | IN_PROGRESS)
Plan:

## Completed
- **C01 — Scaffold, tooling and database:** Monorepo workspaces (`client`, `server`), Vite 8 + React 19 + Tailwind CSS 3.4 (`docs/design/tailwind.config.js`), self-hosted Figtree & Material Symbols, React Router 7, Express 5 + pg 8 pool + migration runner (`docs/schema.sql`), `GET /api/health` reading DB, ESLint 9, Vitest + supertest, `npm run design:preview`, and Playwright responsive test (`320px`–`1440px`).
- **C02 — Auth, app shell, categories and budgets:** JWT access token (15m, in-memory) + rotating SHA-256 `httpOnly` refresh cookie (`rv_refresh` on `/api/auth`), `register`/`login`/`refresh`/`logout`/`me`, 6 seeded default categories (`Food`, `Transport`, `Shopping`, `Bills`, `Education`, `Other`), categories CRUD, budgets `GET`/`PUT` (upsert)/`DELETE`, `AuthPage` (`/signin`, `/signup`) matching `sign_in_sign_up.1of1.html`, `AppShell` (sidebar + mobile drawer with focus trap & Escape) matching `dashboard.1of4.html`, and `motion.css` app animations.
- **C03 — AI extraction, validation and dates (CORE):** Zod `Extraction` strictObject schema, prompt `v1` with 6 few-shot examples, Gemini (`@google/genai`) and Groq (text-only fallback) providers, `llmClient` (timeout, 1 retry on timeout/5xx/network, no retry on 429/invalid output, image-fallback exclusion, `provider`/`model`/`prompt_version`/`latency_ms` metadata), deterministic test fakes, and pure `server/src/rules/` modules (merchant key, `chrono.en.GB` timezone-safe date & `time_hint` resolution, amount grounding & bounds, currency mismatch, category matching, priority-ordered `evaluateIntakeRules`).
- **C04 — Text intake, replies, review actions:** `POST /api/intake/text` and `/api/intake/voice` with per-user `intakeRateLimiter`, `replyBuilder.js` (fixed server templates for `logged`, `question`, `duplicate`, `held`, one-question-at-a-time chips), `intakeService.js` (LLM extraction + `evaluateIntakeRules` + advisory-locked near-duplicate check + `expense_events`), `expenseService.js` and `routes/expenses.js` (`GET /review`, `GET /:id`, `PATCH /:id`, `POST /:id/answer`, `POST /:id/resolve`, `DELETE /:id`), and `createApp({ llmClient })` injection for deterministic tests.

## Decisions and why
- Used `pg_advisory_xact_lock(hashtextextended(user_id, 0))` in `intakeService` and `expenseService` so near-duplicate checks and state transitions serialize per user.
- Injected `llmClient` via `createApp({ llmClient })` so integration tests run against `createFakeProvider` without network or API keys.
- Used `ipKeyGenerator(req.ip)` fallback in `intakeRateLimiter` to satisfy `express-rate-limit` IPv6 validation.
- Kept `expense_date` formatted with `to_char(expense_date, 'YYYY-MM-DD')` in SQL so `pg` never converts `DATE` through JS `Date`/UTC.
- (C03) Decoupled `llmClient` via `createLlmClient`, used `Intl.DateTimeFormat` + `Date.UTC` calendar math, and nullified `amount` on currency/bounds/grounding failures.

## Files changed
- `server/src/app.js`, `server/src/middleware/errors.js`, `server/src/middleware/rateLimit.js`
- `server/src/services/replyBuilder.js`, `server/src/services/intakeService.js`, `server/src/services/expenseService.js`
- `server/src/routes/intake.js`, `server/src/routes/expenses.js`
- `server/test/intake_expenses.test.js`
- `docs/PHASES.md`, `docs/PROGRESS.md`, `docs/interview/C04.md`, `docs/INTERVIEW_NOTES.md`

## Tests and results
- `npm test -- --hookTimeout=30000`: `6 passed (6)`, `46 passed (46)` (`llm.test.js`: 10, `rules.test.js`: 18, `health.test.js`: 4, `auth.test.js`: 5, `categories_budgets.test.js`: 3, `intake_expenses.test.js`: 6).
- `npm run lint`: exited 0 (`eslint .`).
- **Manual check pending user confirmation (from C02):** Open `npm run dev`, sign up at `/signup`, verify redirect to `/app` and mobile drawer/sign-out flow.

## Known bugs
None.

## Blockers
None.

## Env var names (no values)
- `NODE_ENV`, `PORT`, `CLIENT_ORIGIN`, `DATABASE_URL`, `TEST_DATABASE_URL`, `JWT_SECRET`, `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_DAYS`, `MAX_AMOUNT`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GROQ_API_KEY`, `GROQ_MODEL`, `LLM_TIMEOUT_MS`

## How to run
- `npm run dev` — starts Express API (`:4000`) and Vite client (`:5173`, proxying `/api`).
- `npm test` — runs Vitest server tests against `TEST_DATABASE_URL`.
- `npm run test:responsive` — runs Playwright responsive & motion suite.
- `npm run design:preview` — builds `design-preview/*.html` from `docs/design/screens/`.
- `npm run migrate` — applies `docs/schema.sql` to `DATABASE_URL`.
- `npm run lint` — runs ESLint across all workspaces.

## Next chunk
C05 — Receipt upload, duplicates, concurrency test (CORE)

## Open questions
None.
