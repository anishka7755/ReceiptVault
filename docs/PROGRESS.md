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

## Decisions and why
- Kept `llmClient` decoupled from providers via `createLlmClient({ primary, fallback, timeoutMs })` so unit tests inject deterministic fakes without network or API keys.
- Used `Intl.DateTimeFormat` (`en-CA`) + `Date.UTC` calendar math in `server/src/rules/date.js` so `expense_date` never shifts across UTC midnight or host DST.
- Nullified `amount` on `CURRENCY_MISMATCH`, `INVALID_AMOUNT`, and `UNGROUNDED_AMOUNT` in `evaluateIntakeRules` while keeping the raw value in `extraction`.
- (C02) Parsed `rv_refresh` cookie in `authService.js`, formatted `budgets.month` via `to_char`, validated budget limits with `BigInt` paise, deduplicated client 401 refreshes, and kept mobile touch targets >=44px.

## Files changed
- `server/src/llm/schema.js`, `server/src/llm/prompts/v1.js`, `server/src/llm/providers/gemini.js`, `server/src/llm/providers/groq.js`, `server/src/llm/llmClient.js`, `server/src/llm/fakeLlm.js`
- `server/src/rules/merchant.js`, `server/src/rules/date.js`, `server/src/rules/amount.js`, `server/src/rules/currency.js`, `server/src/rules/category.js`, `server/src/rules/status.js`
- `server/test/llm.test.js`, `server/test/rules.test.js`
- `docs/PHASES.md`, `docs/PROGRESS.md`, `docs/interview/C03.md`, `docs/INTERVIEW_NOTES.md`

## Tests and results
- `npm test -- --hookTimeout=30000`: `5 passed (5)`, `40 passed (40)` (`llm.test.js`: 10, `rules.test.js`: 18, `health.test.js`: 4, `auth.test.js`: 5, `categories_budgets.test.js`: 3).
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
C04 — Text intake, replies, review actions

## Open questions
None.
