# ReceiptVault progress

Keep under 8,000 characters. Older chunk entries go to docs/history/. No secret values.

## Current chunk
Chunk: C12 (code ready; accounts and the live check are left for the owner, see DEPLOY.md)
Plan status: IN_PROGRESS (AWAITING_APPROVAL | APPROVED | IN_PROGRESS)
Plan:

## Completed
Older chunks (C01–C08): see [docs/history/C01-C08.md](history/C01-C08.md). C09–C11 and the owner requests after them: [docs/history/C09-C11.md](history/C09-C11.md).
- **C12 part 1 — Whole-app test and hardening:** attacks on the API, phones and browsers as new users, sessions in two tabs, a sleeping server, unknown addresses (fixes in BUGLOG.md). `render.yaml`, `vercel.json`, numbered migrations, `services/userQueue.js`, DEPLOY.md.
- **C12 part 2 — Ready to deploy:** README with screenshots, shared sample account (`npm run sample`), `npm run check:storage`, real iPhone journeys (`tests/iphone.spec.js`, `tests/realApp.js`), two app bugs fixed (sign-out after a database failure, squashed month bars).

## Decisions and why
- Owner (2026-12-19): the app is deployed for recruiters to see and try before the launch gate, with made-up data (01_SPEC_CHANGES L3, L4).
- The sample account is deleted and made again on each run. Its address is fixed, so the script cannot touch any other account.
- A refresh token may be exchanged again for 30 seconds, so two tabs or a lost reply do not sign anyone out. After that, reuse ends every session. Signing out closes the window at once.
- One user's saves wait in `userQueue.js`, not in the database, so one person's burst cannot take every connection.
- Vercel forwards `/api` to Render, so the cookie stays first-party.
- Owner requests (2026-12-18): Budgets is now Analytics (/app/analytics, the old address redirects), budget bars come last, dates sit beside the All expenses title, and the Filters and CSV buttons are gone. The CSV API stays for data requests.
- Voice needs the AI key and a few seconds, but it works the same in every browser and reads amounts as digits. Nothing is logged until the user sends the text.
- Entries in Review count everywhere once they have an amount, with a yellow dot; suspected duplicates count once (01_SPEC_CHANGES A6, A7). This replaces the earlier "waiting" line.
- Several payments on one file share its proof: the first row holds the unique hash, the others use dup_override, so no schema change was needed.
- PDFs are stored on Cloudinary as authenticated raw files and fetched with a signed API link, because free accounts block PDFs on the CDN.
- Fixing a held entry that turns out to be a duplicate now keeps the typed values and flags it, so Keep both can finish it. It used to fail with no way forward.
- Delete my data also closes the account (`DELETE /me`); the dialog says so. Photos go first, under the user's lock.
- An untouched category is not sent when editing, so it is never learned as the user's choice.
- Home keyframes are named `rv-home-rise-fade`: keyframe names are global and the app's rise is 14px, not 18px.
- `tests/real_api.spec.js` runs the real client against the real server on the test database (fake AI and storage), because mocks had hidden three client/API mismatches.

## Tests and results
- Live (2026-12-19) at https://receiptvault-nu.vercel.app: health, sample sign-in, refresh, sign-out, a stored receipt, a typed AI entry (1.7 seconds) and search (0.35 to 0.62 seconds, one run each) all worked. Phone, voice, upload and sleeping-server checks in DEPLOY.md are left for the owner.
- `npm test`: 209 passed in 19 files. `npm run test:responsive`: 91 passed. Lint and client build clean (2026-12-19).
- `npm run check:storage` (2026-12-19): a photo and a PDF were stored, read back unchanged and deleted on the real Cloudinary.
- Real voice check: two synthetic recordings played into Chrome as the microphone were transcribed correctly by the real AI in about 3.5 seconds, and logged as 3 and 2 expenses.
- Real AI check (synthetic data): 3 expenses from one typed message, 3 from one spoken one, and a receipt photo, a PDF bill and a 3-payment screenshot were all read correctly, in 2 to 5 seconds once the overloaded main model was resting (15 seconds for the first message).
- **Search speed goal (p95 under 500ms over 5,000 rows) is not met reliably from this machine.** p95 across runs: 415, 444, 583, 611, 949 and 979ms. The database itself takes at most 25ms per query (EXPLAIN ANALYZE); one empty trip to it takes about 90ms, with spikes to 240ms, and a search needs 2 or 3 trips. Measure again in C12 with the server near the database.
- **Manual checks pending user confirmation** (use `npm run dev` beside `npm run design:preview`, at 1280px and 375px):
  - (Add expense) Upload a photo and a PDF, then open both from All expenses. Take a photo on a phone.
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
- Owner (recommended): set `GEMINI_MODEL=gemini-3.1-flash-lite`. It answered in 1 to 3 seconds in every test; the current model often timed out.

## Env var names (no values)
- `NODE_ENV`, `PORT`, `TRUST_PROXY_HOPS`, `CLIENT_ORIGIN`, `DATABASE_URL`, `TEST_DATABASE_URL`, `JWT_SECRET`, `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_DAYS`, `MAX_AMOUNT`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_BACKUP_MODELS` (optional), `GROQ_API_KEY`, `GROQ_MODEL`, `LLM_TIMEOUT_MS`, `CLOUDINARY_URL`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`

## How to run
- `npm run dev` — starts Express API (`:4000`) and Vite client (`:5173`, proxying `/api`).
- `npm test` — runs Vitest server tests against `TEST_DATABASE_URL`.
- `npm run test:concurrency` — runs the 50-parallel-upload × 3-round concurrency suite.
- `npm run test:responsive` — runs Playwright responsive & motion suite.
- `npm run design:preview` — builds `design-preview/*.html` from `docs/design/screens/`.
- `npm run migrate` — applies `docs/schema.sql`, then `server/migrations/*.sql`, to `DATABASE_URL`.
- `npm run seed -- <account email> [count]` — adds synthetic expenses to that account in `DATABASE_URL`; rerunning replaces only those.
- `npm run sample` — makes the shared sample account again in `DATABASE_URL`.
- `npm run check:storage` — checks the real file storage.
- `npm run lint` — runs ESLint across all workspaces.

## Next chunk
C12 part 3: the owner follows DEPLOY.md, then the live check. C13 can be done before or after it.

### C13 plan (CORE). Plan status: AWAITING_APPROVAL (on hold, owner, 2026-12-19)
Follows EVAL_PLAN.md at its smaller sizes: 60 receipts, 80 notes, 30 voice transcripts, 20 duplicate cases; 60% dev, 40% held-out.
- `scripts/make-eval-data.mjs`: fixed seed, invented shops, truth JSON per item, receipt images clean, rotated, blurred and cropped.
- `eval/run.mjs`, `eval/metrics.js`: real model and real rules, cache, resume, stop on 429, one model with no fallback, counts beside every percentage, results in `eval/results/`.
- Tests with fakes: counts, splits, every metric on hand-worked cases, cache and resume.
- Calls: about 170 for one prompt version, at least 17 minutes at 6 seconds apart, more if the daily quota runs out.
- Change to approve: C14 compares v2 (live) with v3 only. v1 returned one expense in another shape, so its score would not be comparable.

## Open questions
None. C13 waits until the owner takes it off hold.
