# ReceiptVault progress

Keep under 8,000 characters. Older chunk entries go to docs/history/. No secret values.

## Current chunk
Chunk: none
Plan status: none (AWAITING_APPROVAL | APPROVED | IN_PROGRESS)
Plan:

## Completed
Older chunks (C01–C08): see [docs/history/C01-C08.md](history/C01-C08.md).
- **C09 — Proof viewer, review queue, CSV, settings:** `ExpenseModal` (private image, zoom 75-150%, history, attach receipt, change, delete), `ReviewPage`, `EditExpenseModal`, `GET /api/export.csv`, `GET/PATCH /api/settings`, `DELETE /api/me`, `CategoriesModal` (names and monthly limits, also from Budgets), `DeleteDataModal`.
- **C10 — Smart suggestions:** `rules/habits.js` (pure thresholds), `services/habitService.js`, `/api/suggestions`, `/api/habits`, usual amount chip, remembered category, Dashboard card, Settings switches and learned list.
- **C11 — Public home page:** `LandingPage`, `PublicHeader` (left drawer on phones), `styles/motion-home.css` scoped to `.rv-home`.
- **Add expense fixes (owner request, after C11):** several expenses per message (prompt v2, `buildMultiReply`, `SharedDateQuestion`), backup Gemini models, photos of any type and PDFs, `AttachMenu` + `CameraModal`, `useSpeech`, file storage failure no longer loses the expense.
- **Voice and design refinement (owner request):** `useRecorder` + `wav.js` + `VoiceBar`, `POST /api/intake/transcribe`, `rules/speech.js`; refined look on every page (DESIGN.md "Refinement"), bottom tab bar, Logo, `ReceiptArt`, dialogs as sheets, shorter motion, small icon font.

## Decisions and why
- Owner requests (2026-12-18): Budgets is now Analytics (/app/analytics, the old address redirects), budget bars come last, dates sit beside the All expenses title, and the Filters and CSV buttons are gone. The CSV API stays for data requests.
- Voice needs the AI key and a few seconds, but it works the same in every browser and reads amounts as digits. Nothing is logged until the user sends the text.
- Entries in Review count everywhere once they have an amount, with a yellow dot; suspected duplicates count once (01_SPEC_CHANGES A6, A7). This replaces the earlier "waiting" line.
- Several payments on one file share its proof: the first row holds the unique hash, the others use dup_override, so no schema change was needed.
- PDFs are stored on Cloudinary as authenticated raw files and fetched with a signed API link, because free accounts block PDFs on the CDN. Not yet tested against the real service (see Blockers).
- Owner approved batching consecutive non-CORE chunks (2026-12-18); recorded in CLAUDE.md. C09-C11 share one commit because C09 and C10 change the same files.
- Fixing a held entry that turns out to be a duplicate now keeps the typed values and flags it, so Keep both can finish it. It used to fail with no way forward.
- Delete my data also closes the account (`DELETE /me`); the dialog says so. Photos go first, under the user's lock.
- An untouched category is not sent when editing, so it is never learned as the user's choice.
- Home keyframes are named `rv-home-rise-fade`: keyframe names are global and the app's rise is 14px, not 18px.
- `tests/real_api.spec.js` runs the real client against the real server on the test database (fake AI and storage), because mocks had hidden three client/API mismatches.

## Files changed
- Server: `rules/habits.js`, `services/{habitService,accountService,exportCsv,searchService,expenseService,intakeService,replyBuilder}.js`, `routes/{habits,account}.js`, `app.js`, `test/{habits,review_settings,search}.test.js`, `test/e2eServer.js`
- Client: `pages/{Review,Settings,Landing,Expenses,Dashboard,BudgetsTrends,AddExpense}Page.jsx`, `components/{Modal,ExpenseModal,EditExpenseModal,CategoriesModal,DeleteDataModal,SuggestionsCard,PublicHeader,ExpenseList,AppShell}.jsx`, `lib/{reviewReasons,timezones,format,expenseSearch,authContext}`, `styles/motion-home.css`
- Tests: `tests/{real_api,home,responsive,motion,expenses}.spec.js`, `tests/expenses_mocks.js`

## Tests and results
- `npm test`: 16 files, 198 tests passed. `npm run test:responsive`: 87 passed. `npm run lint`: exited 0.
- Real voice check: two synthetic recordings played into Chrome as the microphone were transcribed correctly by the real AI in about 3.5 seconds, and logged as 3 and 2 expenses.
- Real AI check (synthetic data): 3 expenses from one typed message, 3 from one spoken one, and a receipt photo, a PDF bill and a 3-payment screenshot were all read correctly, in 2 to 5 seconds once the overloaded main model was resting (15 seconds for the first message).
- **Search speed goal (p95 under 500ms over 5,000 rows) is not met reliably from this machine.** p95 across runs: 415, 444, 583, 611, 949 and 979ms. The database itself takes at most 25ms per query (EXPLAIN ANALYZE); one empty trip to it takes about 90ms, with spikes to 240ms, and a search needs 2 or 3 trips. Measure again in C12 with the server near the database.
- **Manual checks pending user confirmation** (use `npm run dev` beside `npm run design:preview`, at 1280px and 375px):
  - (C02) Sign up, redirect to `/app`, phone menu, sign out.
  - (Add expense) After fixing the Cloudinary secret: upload a photo and a PDF, then open both from All expenses. Take a photo on a phone.
  - (C07) Dashboard and Budgets look and motion.
  - (C08) `npm run seed -- <your account email>`, then search on `/app/expenses`.
  - (C09) Review cards, a real receipt in the viewer with zoom, the CSV in Excel or Sheets, Settings.
  - (C10) Suggested card on Dashboard (needs the same shop and amount on 3 of the last 7 days).
  - (C11) Home page and its motion.
- **Owner to look at:** the refined design on a computer and a real phone, and voice with a real microphone.
- Monthly limits do not carry over to the next month (as specified).

## Known bugs
None.

## Blockers
- Owner: `CLOUDINARY_API_SECRET` in `.env` is the same value as `CLOUDINARY_API_KEY`, so no receipt file can be stored. Copy the real secret from the Cloudinary console.
- Owner (recommended): set `GEMINI_MODEL=gemini-3.1-flash-lite`. It answered in 1 to 3 seconds in every test; the current model often timed out.

## Env var names (no values)
- `NODE_ENV`, `PORT`, `CLIENT_ORIGIN`, `DATABASE_URL`, `TEST_DATABASE_URL`, `JWT_SECRET`, `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_DAYS`, `MAX_AMOUNT`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_BACKUP_MODELS` (optional), `GROQ_API_KEY`, `GROQ_MODEL`, `LLM_TIMEOUT_MS`, `CLOUDINARY_URL`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`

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
C12 — Deploy and free-tier hardening (owner creates the accounts and sets the secrets)

## Open questions
None.
