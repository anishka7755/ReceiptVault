# Phases (15 chunks, in this order)

Tick the box only when the exit test passes. One chunk may take more than one session: commit a tested part, keep it IN_PROGRESS with the remaining steps in PROGRESS.md, and the next /next resumes it. Do not add or split chunk IDs without the owner's approval.

| Done | ID | CORE | Chunk |
|---|---|---|---|
| [x] | C01 | | Scaffold, tooling and database |
| [x] | C02 | | Auth, app shell, categories and budgets |
| [x] | C03 | CORE | AI extraction, validation and dates |
| [x] | C04 | | Text intake, replies, review actions |
| [x] | C05 | CORE | Receipt upload, duplicates, concurrency test |
| [x] | C06 | | Image extraction, Add expense screen, voice |
| [x] | C07 | CORE | Analytics, Dashboard, Budgets and trends |
| [x] | C08 | | All expenses and smart search |
| [x] | C09 | | Proof viewer, review queue, CSV, settings |
| [x] | C10 | | Smart suggestions |
| [x] | C11 | | Public home page |
| [ ] | C12 | | Deploy and free-tier hardening |
| [ ] | C13 | CORE | Synthetic data and eval harness |
| [ ] | C14 | CORE | Prompt iterations v1-v3 (v2 is live since 2026-12-18; the next iteration is v3) |
| [ ] | C15 | | README, demo and mock defense |

Every chunk with UI also passes: DESIGN.md matching check, MOTION.md check and npm run test:responsive.
Launch chunks L1-L5 (LAUNCH.md) are added only when the owner asks.

## Details (goal / files / exit test). Work through the steps in order
- C01: (a) workspaces, Vite client with design/tailwind.config.js, self-hosted font and icons, router, Express server, npm run design:preview (scripts/design-preview.mjs), Vitest, ESLint, Playwright responsive test; (b) migration runner, apply schema.sql, db pool, health / root, client/, server/ / both start; lint, test, test:responsive and design:preview run; schema applies to a fresh test DB; health reads DB.
- C02: (a) register, login, refresh, logout, me; sign-in/up screen; app shell with sidebar and mobile drawer; protected routes; (b) default categories (Food, Transport, Shopping, Bills, Education, Other), CRUD, budget upsert / routes, services, middleware, pages / auth, uniqueness and isolation tests pass; shell matches the design HTML; manual sign-in works.
- C03: (a) llmClient, Gemini and Groq providers, Zod schema, prompt v1, fakes; (b) pure rules and date resolution / llm/, rules/ / invalid output rejected; fallback works under mocked failures; every row of INTAKE_RULES.md has a passing test.
- C04: text and voice intake, reply object, answer, resolve, edit, delete, events / routes, services/intake / a note becomes logged, question or held; answers and resolve work; isolation test.
- C05: (a) upload checks, memory only, hash, private storageClient, proof stream endpoint; (b) advisory lock, exact and near checks, savepoint path, keep both, shared-image delete; (c) 50 parallel submissions of one file against the test DB, fakes, limiter off / middleware, storage/, services/duplicates, test/concurrency / wrong type and oversize rejected; another user cannot fetch proof; keep both works; exactly 1 original and 49 DUPLICATE_FLAGGED, repeated 3 times.
- C06: (a) image to model with 3 synthetic fixture receipts; (b) chat-style page, picker and drag-drop with preview and downscale, quick chips, reply cards, Undo, mic, all states / llm, intake, pages/Add / fixture yields validated fields or NEEDS_REVIEW (one manual real call); component tests; mic fills box, hidden with hint when unsupported.
- C07: (a) summary, trends, patterns queries; (b) Dashboard (period chips, KPIs, quick add, budgets, recent) and Budgets and trends / services/analytics, pages / results match fixture data, including empty month and Uncategorized; charts render from live endpoints.
- C08: (a) table and mobile cards, filters, sort, pages; (b) SEARCH.md in full with 5,000-row seed / rules/searchQuery, services/search, pages/Expenses / SEARCH.md test list, paging and isolation tests pass; p95 recorded.
- C09: (a) proof viewer with zoom and history, attach receipt later, review cards; (b) CSV, settings (categories, budgets, timezone), delete my data / pages/Review, export, settings / actions update rows; export respects filters and is injection-safe; delete removes rows and calls image delete.
- C10: SMART_FEATURES.md in full, Dashboard cards, Settings controls / services/habits / its test list passes.
- C11: public home page from design/screens/public_home / pages/Landing / signed-out and signed-in buttons route correctly; no portfolio wording anywhere in client/.
- C12: vercel.json, Render config, production cookies, waking state, security check / config / manual: live sign-in, add, refresh, phone check. Keep the site unadvertised until the launch gate. User creates accounts and sets secrets.
- C13: (a) generator for all EVAL_PLAN sets with ground truth and splits; (b) harness, cache, resume, metrics / scripts/, eval/ / required counts; npm run eval prints the table (tests use fakes).
- C14: run v1, improve to v2, v3 on dev; held-out reported / prompts/ / results table committed; false-accept rate reported.
- C15: README, Mermaid diagram, limitations, demo script, secrets and history check before going public; 10 interview questions with answers / README, docs/interview / a stranger can run it in 10 minutes and the user rehearses 10 questions (user confirms both).

## If time runs short
Cut C10, then CSV export (C09), then the time-of-day chart (C07). Never cut C05, C08, C13 or C15. Demoable around C09.
