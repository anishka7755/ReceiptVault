# Approved spec changes (these override 00_SPEC.md and 00_SPEC_2.md)

The owner approved the defaults and added UX, design and feature requests. 00_SPEC*.md is the original spec split for file size; only its Scope paragraph was edited.

## Handoff
- H1. /next, /status, /explain are Antigravity skills in .agents/skills/, not workflows (Antigravity marks workflows deprecated).
- H2. 15 chunks (owner request; PHASES.md numbering replaces any older numbering), including smart search (C08), smart suggestions (C10) and the home page (C11). Sign-up/sign-in screens and the app shell are in C02; the Add expense screen is in C06.

## Platform
- P1. Auth: Vercel rewrites /api/* to Render, so the refresh cookie is first-party: httpOnly, Secure, SameSite=Lax, path /api/auth, rotated on use, hash stored in refresh_tokens. Access token 15 minutes, in memory. Replaces the SameSite=None idea. CORS allowlist stays.
- P2. GEMINI_MODEL from env (a Flash-Lite model). Groq fallback for text only. No Tesseract baseline.
- P3. Repo stays private until C15 and a secrets check.

## Schema and correctness (see schema.sql, INTAKE_RULES.md)
- S1. dup_override: "keep both" excludes the row from the unique hash index.
- S2. A zero, negative or too-large amount is stored as NULL; the raw value stays in extraction.
- S3. Unique violation: roll back to a savepoint, then re-insert as DUPLICATE_FLAGGED.
- S4. A per-user advisory lock wraps the duplicate checks and insert. The near-duplicate check runs BEFORE insert (replaces pipeline step 10).
- S5. review_reasons[] holds all reasons; review_reason is the primary one.
- S6. Composite foreign keys stop cross-user category, budget and duplicate links.
- S7. New tables: refresh_tokens, expense_events (history), habit_prefs. New columns: merchant_key, category_source, dup_override, users.suggestions_enabled, users.habits_enabled. New source value: suggestion.
- S8. A proof image is deleted from Cloudinary only when no other row uses it. Delete-my-data removes images and rows.
- S9. Analytics show an "Uncategorized" group.

## Trust and quality
- T1. For text and voice, the amount must be traceable to the user's words; otherwise ask them to confirm (UNGROUNDED_AMOUNT).
- T2. Foreign currency: CURRENCY_MISMATCH, review.
- T3. Dates parsed with chrono en.GB (day before month). "kal" is ambiguous: ask.
- T4. Near-duplicate rule stays: same amount and merchant within one day. One exception: an accepted suggestion checks the same day only, because the user explicitly confirmed a repeat.
- T5. Eval has a dev set and a held-out set, separate from few-shot examples, with caching and resume.
- T6. Concurrency test fakes AI and storage and disables rate limiting.

## User experience (owner requests)
- U1. Very easy to use: one message, minimal taps, quick add on Dashboard, short replies, Undo.
- U2. Add expense is chat style. The server replies: logged, one question, duplicate choice, or held in Review. Reply wording is fixed server text; the AI never writes it or decides.
- U3. Learning from usage: repeat suggestions, usual amounts, remembered categories, with Pause, Forget and Stop suggesting (SMART_FEATURES.md). No model training and no self-changing features.
- U4. Public home page at /; Try it goes to sign up when signed out; signed-in users see Go to dashboard. App pages require sign-in.
- U5. Design: the owner's exported Forest Night design is final and strict (DESIGN.md). Honest copy: no testimonials, user counts or partner logos.
- U6. No chat history is stored beyond expenses and their events. The conversation resets on reload; unfinished entries remain in Review.

## Latest owner requests (override anything older)
- D1. Tailwind CSS 3.4 with the design's config; self-hosted fonts and icons.
- D2. Default categories are the six in the design: Food, Transport, Shopping, Bills, Education, Other. Users can add more.
- D3. Password minimum 8 (as drawn). Page name "Dashboard". Dashboard period chips.
- D4. The design's animations are mandatory (MOTION.md).
- R1. Everything fully responsive from 320px (RESPONSIVE.md).
- Q1. Easy search across many entries (SEARCH.md); search_text column and trigram index.
- Q2. A receipt can be attached later to an expense without proof.
- L1. May launch: no portfolio or demo-project wording in the product; launch gate in LAUNCH.md. Replaces "not a launch product".
- L2. Proof images are private and streamed through the API. CSV has has_receipt, not a proof URL.

- A1. One message, voice note or file can hold several expenses (max 20). Each becomes its own entry; a receipt is still one entry with its total. A date missing from several is asked once. Prompt v2 (AI_CONTRACT.md).
- A2. Receipts can be a photo (JPG, PNG, WebP, HEIC; other photo types are converted in the browser) or a PDF, from the camera, the gallery or a file.
- A3. Voice is recorded in the browser (up to 2 minutes), transcribed by Gemini and put in the text box to check before sending. It replaces the browser speech service, which kept failing. Audio is never stored. Notes and transcripts may be up to 1000 characters.
- A4. Backup Gemini models (GEMINI_BACKUP_MODELS) when the main one is overloaded or slow, for files too.
- A5. If the file cannot be stored but can be read, the expense is recorded without proof and the reply says so.

- D8. The CSV download is removed from the app (owner request, 2026-12-18). The API stays for data requests. Budgets and trends is now called Analytics.
- A6. Entries in Review count in every total as soon as they have an amount, marked with a yellow dot (owner request, 2026-12-18). It replaces "LOGGED counts toward every total" in 00_SPEC_2.md. With no date they count on the day they were added. A suspected duplicate does not count while its earlier entry exists, so one payment never counts twice. Suggestions and habits still learn from LOGGED entries only.
- A7. A suspected duplicate shows both entries side by side with every choice: paid again (keep both), keep the earlier one, keep the new one (it takes over the earlier receipt and category), and view the earlier entry.
- D7. The owner asked for a premium refinement of the whole design on 2026-12-18. DESIGN.md "Refinement" describes it and overrides docs/design/ and D4 where they differ.
- D5. Only the public home page shows small "Made with ❤️ by Anishka" in its footer: bottom right from 640px, centred on phone widths, positioned so ReceiptVault does not move. No other page or state shows it.
- D6. The home page mobile menu opens from the side (left drawer), never from the top.
- L3. Recruiters may open and try the app before the LAUNCH.md gate (owner decision, 2026-12-19). It is linked from the owner's portfolio only. The README and the link ask visitors to use made-up data. Anyone else still waits for the gate.
- L4. A shared sample account with made-up data (sample@example.com, made by npm run sample). Its sign-in is public on purpose and is given in the README, never in the app.

## Cut order if time is short
C10, then CSV export (C09), then the time-of-day chart (C07). Never cut C05, C08, C13 or C15.
