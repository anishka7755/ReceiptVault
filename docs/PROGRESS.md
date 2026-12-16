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
- **C05 — Receipt upload, duplicates, concurrency test (CORE):** Memory-only `multer` upload (`10 MB` limit, `file-type` magic-byte check for JPG/PNG/WebP, SHA-256 hash), private `storageClient` (Cloudinary `type: 'authenticated'` + `fakeStorage`), `POST /api/intake/image` (pre-hash duplicate check before upload, LLM outside transaction, advisory lock + `SAVEPOINT` fallback on `exp_user_hash_uq`), `GET /api/expenses/:id/proof` (owner-only `Cache-Control: private`), `POST /api/expenses/:id/proof` (attach later without LLM, `409` on duplicate hash), shared-image delete reference check, and `npm run test:concurrency` (50 parallel uploads × 3 rounds).
- **C06 — Image extraction, Add expense screen, voice:** 3 synthetic fixture receipt PNGs + `server/test/image_intake.test.js`, `intakeService` storing `_meta` (`provider`, `model`, `prompt_version`, `latency_ms`) inside `extraction`, `client/src/lib/imageDownscale.js`, `client/src/pages/AddExpensePage.jsx` (chat stream matching `add_expense` design HTML, `logged` Undo/Change, `question` chips/Decide later/custom input, `duplicate` Keep both/Discard/View earlier, `held` Fix now, drag-drop & picker preview/remove, Web Speech API `Speak` with unsupported hint, reading dots, error/offline/session-expired states), and Playwright tests (`add_expense.spec.js`, `responsive.spec.js`, `motion.spec.js`).

## Decisions and why
- Used `fileParallelism: false` and `30s` test/hook timeouts in `server/vitest.config.js` so DB integration suites share `TEST_DATABASE_URL` cleanly without cross-file Neon pool contention.
- Scoped `proof_public_id` reference checks in `deleteExpense` and `resolve` (`discard`) to `(proof_public_id, user_id)` so storage cleanup happens only when no remaining row of that user references the proof.
- Reused `proof_url` and `proof_public_id` from the earliest matching `image_sha256` row when flagging `EXACT_PROOF` duplicates, and deleted any redundant concurrent upload after commit.
- Stored `_meta` (`provider`, `model`, `prompt_version`, `latency_ms`) inside `expenses.extraction` in `intakeService.js` to match `AI_CONTRACT.md`.
- Used `className="hidden"` on the `<input type="file" />` triggered by `Attach receipt` so `sr-only` (1×1px) does not fail the 44px touch-target check on mobile.

## Files changed
- `server/src/services/intakeService.js`
- `server/test/fixtures/receipts/` (`receipt-clear.png`, `receipt-unclear.png`, `non-receipt.png`)
- `server/test/image_intake.test.js`
- `client/src/lib/imageDownscale.js`, `client/src/pages/AddExpensePage.jsx`, `client/src/App.jsx`
- `tests/add_expense.spec.js`, `tests/responsive.spec.js`, `tests/motion.spec.js`
- `docs/PHASES.md`, `docs/PROGRESS.md`, `docs/interview/C06.md`, `docs/INTERVIEW_NOTES.md`

## Tests and results
- `npm test`: `9 passed (9)`, `55 passed (55)` (`concurrency.test.js`: 1, `intake_expenses.test.js`: 6, `upload_duplicates.test.js`: 4, `image_intake.test.js`: 4, `categories_budgets.test.js`: 3, `auth.test.js`: 5, `health.test.js`: 4, `rules.test.js`: 18, `llm.test.js`: 10).
- `npm run test:responsive`: `39 passed` across `responsive.spec.js` (`320px`–`1440px` including `/app/add`), `motion.spec.js` (`rv-rise-fade`, `rv-msg-slide`, `rv-dot-pulse`, `reducedMotion`), and `add_expense.spec.js` (6 tests).
- `npm run lint`: exited 0 (`eslint .`).
- **Manual check pending user confirmation:**
  - (C02) Open `npm run dev`, sign up at `/signup`, verify redirect to `/app` and mobile drawer/sign-out flow.
  - (C06) On `/app/add` with `npm run dev`, upload one synthetic receipt with a real `GEMINI_API_KEY` in `.env` and confirm validated fields or `NEEDS_REVIEW`; verify `Add expense` UI & motion (`rv-msg`, `rv-dot-1..3`) at 1280px and 375px.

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
C07 — Analytics, Dashboard, Budgets and trends (CORE)

## Open questions
None.
