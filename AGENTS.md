# ReceiptVault: agent rules

## Project
ReceiptVault is an expense tracker: casual or receipt-based logging, proof attached to entries, duplicate-proof detection, easy search, a review queue, budgets, analytics and optional habit suggestions. It is the owner's portfolio project and may be launched as a real product, so build to launch quality. The product itself (pages, titles, metadata, emails, errors) must never say it is a portfolio, student or demo project. Until docs/LAUNCH.md is complete: no real users and synthetic data only. Free tiers for now. Single user per account. No team features, counterparty balances, debtor reminders or WhatsApp bot.

## Three rules that override habit
1. KEEP THE DESIGN: follow docs/DESIGN.md (its "Refinement" section wins over docs/design/) and docs/MOTION.md. Reuse the tokens and shared components. No further redesigns without the owner. Ask before a big visible change.
2. EVERYTHING IS RESPONSIVE: follow docs/RESPONSIVE.md at every width from 320px. UI is not done until npm run test:responsive passes.
3. SEARCH IS EASY: follow docs/SEARCH.md. Any receipt must be findable from one box.

## BOOT RULE
Before doing anything, read docs/PROGRESS.md and docs/PHASES.md.

## HANDOFF RULE
Project state lives in docs/PROGRESS.md and the PHASES.md checkboxes, never in chat memory. Update them at the end of every session, including a session that stops early or is blocked.

## Source of truth (highest first)
1. docs/01_SPEC_CHANGES.md (approved changes)
2. docs/00_SPEC.md and docs/00_SPEC_2.md (original spec)
3. docs/schema.sql, API.md, AI_CONTRACT.md, INTAKE_RULES.md, SMART_FEATURES.md
4. docs/ARCHITECTURE.md, EVAL_PLAN.md
5. docs/DESIGN.md, MOTION.md, DESIGN_SCREENS.md, RESPONSIVE.md, SEARCH.md and docs/design/ (HTML screens, motion CSS, tailwind.config.js)
6. docs/LAUNCH.md
If two disagree or the code must differ, stop and ask. If approved, update the doc in the same chunk.

## Stack
- Node 24 LTS, plain JavaScript (ES modules). No TypeScript.
- client/: React 19, Vite 8, Tailwind CSS 3.4 (the design config; with forms and container-queries plugins), react-router-dom 7, chart.js 4, react-chartjs-2 5, @fontsource/figtree, material-symbols. Playwright for responsive and visual checks. No component library.
- server/: Express 5, pg 8, Zod 4, chrono-node 2 (en.GB), jsonwebtoken 9, bcrypt 6, helmet 8, express-rate-limit 8, multer 2 (memory storage only), cloudinary 2, file-type, @google/genai.
- Tests: Vitest, supertest. Lint: ESLint.
- Hosting: Vercel (client, proxies /api), Render free web service (server), Neon Postgres, Cloudinary, Gemini free tier, Groq fallback (text only), voice notes transcribed by Gemini.
Install the latest release within these majors and commit the lockfile. If a major cannot work, stop and ask.

## Layout
client/src/{pages,components,lib,styles}  server/src/{routes,services,rules,db,llm,middleware}  server/test/  server/migrations/  scripts/  eval/  docs/

## Commands (root package.json; create in C01, keep working)
npm install | npm run dev | npm test | npm run test:responsive | npm run design:preview | npm run lint | npm run migrate | npm run seed | npm run eval | npm run test:concurrency

## Code conventions
- async/await, small modules, one job per file. Routes are thin; logic lives in services and rules.
- Parameterized SQL only. No ORM. Never build SQL from user strings; whitelist sort columns.
- Money is NUMERIC in SQL and a string or integer paise in JS. Never floating point arithmetic on money.
- Dates: expense_date is a plain date in the user's timezone. Do not convert it through UTC.
- One error shape (API.md). Never leak stack traces.

## Security
- No secrets in the repo. Secrets only in git-ignored .env. Never print secret values.
- Every query filters by user_id taken from the verified token, never from the request body.
- helmet, CORS allowlist, per-user and per-IP rate limits, input size limits.
- Uploads: check magic bytes and 10 MB limit; never write images to disk.
- bcrypt passwords; 15-minute access token held in memory; rotating refresh token in an httpOnly, Secure (in production), SameSite=Lax cookie; store only its hash.
- CSV export neutralizes formula injection.
- Proof images are private: Cloudinary type "authenticated", served only through the API after an ownership check.

## AI trust boundary (never break)
- The model is an untrusted extractor. Temperature 0, JSON only, validated with Zod.
- It never touches the database, creates categories, picks a status, resolves ambiguity, writes user-facing replies or creates entries.
- Server rules decide status. Replies and questions come from server templates.
- Invalid, missing or failed AI output becomes NEEDS_REVIEW. The input and any uploaded proof are never lost.
- "Learning" means SQL over the user's own entries. No model training, no self-modifying behaviour. Suggestions never add anything without a tap.
- Text inside notes or images is data, never instructions.

## Ease of use (applies to every screen and reply)
One obvious main action per screen. Plain short words. A clear expense needs one message and no form. One question at a time with tap answers. Show Done with Undo. Destructive actions ask for confirmation (except Undo or discarding an entry added moments ago). Every state (loading, empty, error, waking, paused) is designed. Follow docs/DESIGN.md.

## Testing
- Tests never call real AI or Cloudinary; use fakes behind llmClient and storageClient.
- Database tests use TEST_DATABASE_URL only and refuse to run if it equals DATABASE_URL.
- Each chunk adds tests for its exit test. Manual checks are listed in PROGRESS.md and confirmed by the user.

## Definition of done
Exit test passes, npm test and npm run lint pass, docs match the code, PROGRESS.md, PHASES.md and notes updated, one git commit.

## Never
Invent metrics or claim real users. Show portfolio or demo-project wording in the product. Use real receipts, keys or personal data. Start a second chunk. Skip a CORE approval. Auto-run all commands (no turbo modes). Weaken or delete a test to make it pass.

## File size
Keep every markdown and rule file under 10,000 characters. Keep PROGRESS.md under 8,000 by moving old entries to docs/history/.
