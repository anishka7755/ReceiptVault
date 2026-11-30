# ReceiptVault: Project Spec

Scope: portfolio project that may be launched as a real product (changed by the owner; see LAUNCH.md). Until the launch gate is passed: no real users, synthetic data only, 100% free tier. All data used for testing and evaluation is synthetic. Never claim production traffic or real users that do not exist. The product never describes itself as a portfolio or demo project.

Stack (all free tier): React + Vite + Tailwind + Chart.js on Vercel (Hobby); Node.js + Express on a Render free web service; PostgreSQL on Neon free; Cloudinary free for proof images; Google Gemini free tier for extraction; browser Web Speech API for voice. Language: plain JavaScript. Verified against provider docs in November 2026; limits change, so recheck.

## 1. Core concept and purpose

Problem: students, freelancers and small teams spend money all month and lose the evidence. Receipts fade or sit in a gallery, UPI screenshots pile up unlabeled, and at month end nobody can say where the money went or prove a payment. ReceiptVault makes capture fast (drop a receipt, type or say a casual note) and keeps the proof attached to the entry, so every expense answers two questions: where did the money go, and can I show it?

Users: students on a stipend, freelancers needing reimbursement and tax records, small teams with shared costs. The MVP is single-user. A team workspace is phase 2 (the schema can later swap user ownership for workspace ownership). Do not claim team features until they exist.

Distinct from a WhatsApp khata/udhaar ledger:

| | Khata / udhaar ledger | ReceiptVault |
|---|---|---|
| Core object | Counterparty balance (who owes whom) | Expense with evidence attached |
| Main value | Dues, reminders, running balances | Proof, budgets, spending patterns |
| Text and voice | The product itself | Fast capture modes feeding one pipeline |
| Integrity feature | Balance correctness | Duplicate-proof detection and review queue |
| Analytics | Per-person dues | Category, time and budget patterns |

Hard rule: no counterparty balances, no debtor reminders, no WhatsApp bot. That would turn this into a different product.

Positioning (honest): expense trackers are a crowded category and no competitor survey is included here. Builder should be ready for "who else does this and why yours?" with one sentence: a personal expense log where every entry can carry proof, duplicate proofs are caught, and AI only suggests, never decides.

Free-tier facts to design around:
- Render free web service: sleeps after about 15 minutes idle, cold start up to about a minute, ephemeral disk (wiped on restart), 750 free instance hours a month.
- Neon free: 1 GB per project, 100 compute-hours a month, scales to zero after 5 minutes idle, no expiry. Do NOT use Render's free Postgres (expires after 30 days, no backups).
- Cloudinary free: 25 monthly credits shared across storage, bandwidth and transformations (about 1 GB storage or 1 GB bandwidth per credit), image size cap about 10 MB.
- Gemini free tier (Flash or Flash-Lite): rate-limited, model IDs change often, keep the model name in an env var, treat free-tier inputs as possibly seen by the provider: synthetic data only. Keep a fallback provider behind one llmClient file.
- Web Speech API: best in Chromium browsers, patchy elsewhere, audio processed by the browser vendor's service. Text fallback is mandatory.
- Because disk is ephemeral, never store images locally: images go to Cloudinary, the DB stores URL, public ID and hash.

## 2. User experience: two-part interface

Part 1, Intake Zone (always visible at the top):
- Receipt/proof upload: drag and drop or camera picker, preview before submit, JPG/PNG/WebP up to 10 MB, client-side downscale to about 1600 px, remove or replace before submit.
- Casual note: one text box with example placeholders (paid 450 at swiggy last night), Enter submits.
- Voice: mic button writes the live transcript into the text box so the user can edit before submitting. Unsupported browsers hide the mic and show a hint.
- Combined submit: image and note can go together; the note supplies missing context such as category.
- Result card after submit: status chip (Logged, Needs review, Possible duplicate), extracted fields editable, one-tap actions.
- Edge states: uploading, reading receipt, server waking (cold start) with automatic retry, AI unavailable (entry saved for review, never lost).

Part 2, Analytics and Expense Ledger Dashboard:
- KPI strip: spent this month, budget remaining, percent of entries with proof, items awaiting review.
- Budgets: category bars against monthly limits, over-budget highlighted.
- Trends: daily spend line for the month, monthly bars for the last six months (Chart.js).
- Patterns: day-of-week chart and time-of-day chart with an explicit "unknown" bucket.
- Ledger table: search (merchant, note), filters (date range, category, status, proof/no proof), sorting, pagination, proof icon per row.
- Proof viewer: modal with zoomable image, fields, entry history.
- Review queue: flagged entries with reason chips. Actions: fix and log, keep both (not a duplicate), discard.
- Export: CSV of current filters including proof URL column.
- Settings: categories, monthly budgets, timezone, delete my data.

## 3. AI trust boundary and deterministic validation

Principle: the LLM is an untrusted extractor of structured data. It returns JSON at temperature 0, validated against a strict schema. The model never touches the database, never creates categories, never decides a status, never resolves ambiguity by guessing. AI is an accelerator, not a dependency: if it fails, the entry is saved as NEEDS_REVIEW with the proof attached.

Intake pipeline (one code path for upload, text and voice):
1. Authenticate, rate-limit per user, check input limits (image type by magic bytes and size, note at most 500 characters).
2. If an image is present, compute SHA-256 of raw bytes in memory (image_sha256).
3. If an original with the same hash exists, skip upload and reuse its proof URL.
4. Otherwise upload to Cloudinary.
5. Call the model with image and note, with timeout and one retry.
6. Validate output with Zod. Invalid or missing output becomes NEEDS_REVIEW (AI_UNAVAILABLE or INVALID_OUTPUT).
7. Resolve relative dates on the server (chrono-node, user's timezone, logging time). The model returns the phrase, not the date.
8. Apply the deterministic rules to choose status.
9. Insert in a transaction. A unique violation on the hash index is caught and re-inserted as DUPLICATE_FLAGGED with duplicate_of.
10. Run near-duplicate check, then return status and suggested next action.

Model output contract (all fields nullable; null means not found, never a guess): amount, currency, merchant, category_suggestion (one of the user's category names or null), date_text (as written, e.g. 2026-11-20 or "last night"), time_hint (clock time or word like night), payment_method (UPI, card, cash, null), confidence (per-field, weak hint only), is_receipt_like.

Deterministic rules:
- Amount missing: NEEDS_REVIEW (MISSING_AMOUNT).
- Amount zero, negative or above configured cap: NEEDS_REVIEW (INVALID_AMOUNT), never clamped.
- Date missing or unparseable: NEEDS_REVIEW (MISSING_DATE); review form pre-fills today for one-click confirm.
- Date more than one day in the future or older than five years: NEEDS_REVIEW (SUSPICIOUS_DATE).
- Category not among the user's categories: left uncategorized, never auto-created.
- Image not receipt-like: NEEDS_REVIEW (NOT_A_RECEIPT).
- Same user and identical image bytes: DUPLICATE_FLAGGED (EXACT_PROOF) with duplicate_of.
- Same user, same amount and normalized merchant within one day: DUPLICATE_FLAGGED (NEAR_DUPLICATE).
- Everything valid: LOGGED.

Failure modes to design for: image-borne prompt injection (text inside a receipt trying to instruct the model) is contained by schema validation plus a no-write model role; model rate limits (429) fall back to NEEDS_REVIEW and keep the proof; hallucinated merchants are stored as written but only used for the near-duplicate key.

