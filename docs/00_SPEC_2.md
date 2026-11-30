## 4. Database design and aggregations

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  display_name text,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  currency char(3) NOT NULL DEFAULT 'INR',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  color text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX categories_user_name_uq ON categories (user_id, lower(name));

CREATE TABLE budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  month date NOT NULL CHECK (EXTRACT(DAY FROM month) = 1),
  limit_amount numeric(12,2) NOT NULL CHECK (limit_amount > 0),
  UNIQUE (user_id, category_id, month)
);

CREATE TABLE expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  amount numeric(12,2) CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'INR',
  merchant text,
  note text,
  expense_date date,
  expense_time time,
  logged_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL CHECK (source IN ('upload','text','voice','manual')),
  has_proof boolean NOT NULL DEFAULT false,
  proof_url text,
  proof_public_id text,
  image_sha256 char(64),
  status text NOT NULL DEFAULT 'LOGGED'
    CHECK (status IN ('LOGGED','NEEDS_REVIEW','DUPLICATE_FLAGGED')),
  review_reason text,
  duplicate_of uuid REFERENCES expenses(id) ON DELETE SET NULL,
  raw_input text,
  extraction jsonb,
  prompt_version text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT logged_needs_core CHECK (status <> 'LOGGED' OR (amount IS NOT NULL AND expense_date IS NOT NULL)),
  CONSTRAINT proof_consistent CHECK (has_proof = (proof_url IS NOT NULL))
);

CREATE INDEX exp_user_date_idx ON expenses (user_id, expense_date DESC) WHERE status = 'LOGGED';
CREATE INDEX exp_user_cat_date_idx ON expenses (user_id, category_id, expense_date) WHERE status = 'LOGGED';
CREATE INDEX exp_user_review_idx ON expenses (user_id, logged_at DESC) WHERE status <> 'LOGGED';
CREATE UNIQUE INDEX exp_user_hash_uq ON expenses (user_id, image_sha256)
  WHERE image_sha256 IS NOT NULL AND status <> 'DUPLICATE_FLAGGED';
CREATE INDEX exp_neardup_idx ON expenses (user_id, amount, expense_date);
```

Workflow states: LOGGED counts toward every total. NEEDS_REVIEW and DUPLICATE_FLAGGED are excluded from totals and shown as an awaiting-review count. Transitions: NEEDS_REVIEW to LOGGED after the user fixes it; DUPLICATE_FLAGGED to LOGGED (keep both) or deleted (discard).

Constraints and isolation:
- Per-user isolation: every query filters by user_id from the verified token, plus an integration test that user A cannot read or edit user B's rows. Row-level security is a stretch goal.
- Race-safe duplicate proofs: the partial unique index. Two simultaneous uploads of one file give one original and one flagged row, because the loser hits the unique violation and is re-inserted as DUPLICATE_FLAGGED.
- Money: NUMERIC, never floating point. One currency per user in the MVP.

Key aggregations (all on status = 'LOGGED' only):
- Category spend vs budget for a month: categories LEFT JOIN budgets (month) LEFT JOIN expenses (date within month), GROUP BY category and limit.
- Daily trend: SUM(amount) GROUP BY expense_date within a range.
- Day of week: SUM(amount) GROUP BY EXTRACT(ISODOW FROM expense_date).
- Time of day: CASE on EXTRACT(HOUR FROM expense_time): NULL gives 'unknown', 5-11 morning, 12-16 afternoon, 17-21 evening, else night; SUM(amount) GROUP BY bucket.

logged_at records when the user typed or uploaded, not when they spent, so time-of-day analytics use expense_time (from the receipt or a hint like "last night") and show the rest as unknown. Say this in the UI.

## 5. Testing, evaluation and honest limitations

Test layers: unit tests for validation rules and date resolution; integration tests for the intake pipeline and per-user isolation; a concurrency test firing 50 parallel submissions of one file asserting exactly one original and 49 DUPLICATE_FLAGGED rows (npm run test:concurrency).

Evaluation data (all synthetic):
- Receipt images, 60 to 100: generated from templates (HTML rendered to PNG): restaurants, groceries, fuel, cab, UPI success screens, in rupee sign, Rs and INR formats, with rotated, blurred and cropped variants, each with ground-truth JSON.
- Text notes, 80 to 100: clear (paid 450 at swiggy last night), Hinglish (chai 20 rs kal), ambiguous (paid rent), invalid (spent -50, paid 0), injection attempts, future dates.
- Voice transcripts, 30 to 40: typed transcripts imitating speech-recognition errors (four fifty, misspelled merchant). Real audio only if the builder records their own, reported separately.
- Duplicate cases, 20: identical bytes, re-saved JPEG, cropped screenshot, same amount and merchant typed twice.

Metrics (npm run eval, report only what the script prints):
- Amount exact match, date match, normalized merchant match, category agreement, per prompt version.
- Review-routing precision and recall (ambiguous or invalid inputs should go to NEEDS_REVIEW).
- FALSE-ACCEPT RATE: share of ambiguous or invalid inputs auto-logged with an invented value. Headline safety number.
- Exact-duplicate recall (expect 100 percent); near-duplicate and re-saved-image recall measured honestly (re-saved or cropped images change bytes, so exact hashing misses them).
- Prompt version table v1, v2, v3, plus optional regex-only baseline for text notes.
- p50 and p95 extraction latency, share of 429 responses.

Limitations to state candidly:
- Free-tier cold starts (Render about a minute, Neon similar after idle); UI shows a waking state and retries.
- Ephemeral disk: proof images depend on Cloudinary and its monthly credits.
- SHA-256 only catches byte-identical files; perceptual hash is a stretch goal.
- "Proof" means stored evidence, not verified evidence. No fraud-prevention claims.
- Browser speech recognition varies by browser and sends audio to the vendor's service.
- No bank or UPI API sync: every entry comes from user input.
- All evaluation data is synthetic; no production traffic or real users.
- Free-tier AI limits and data handling may change; sensitive data must not be sent.
- Single-user MVP; team workspaces are phase 2.

Interview angle: the three hard parts to explain line by line are the race-safe duplicate handling, the AI trust boundary with its false-accept measurement, and the analytics SQL. The rest is conventional full-stack work.

| They may ask | Anchor the answer on |
|---|---|
| Why not trust the LLM output? | Schema validation, no-write role, false-accept rate |
| How do you catch duplicate proofs under concurrency? | Partial unique index and re-insert as flagged |
| What does SHA-256 miss? | Re-saved or cropped images, and what you would add next |
| How is "last night" handled? | Server-side date resolution, not the model |
| Why a review queue instead of guessing? | Wrong totals silently corrupt every chart |
| Who uses it? | Honest: nobody yet, synthetic eval, production-style build |

Answer template for every interview answer: Problem, Constraint, Decision, Trade-off, Result.

Resume bullets (brackets filled ONLY from the builder's own measured results; never invent numbers):
- Built ReceiptVault, a proof-first expense tracker where AI extraction is schema-validated and cannot write data, reaching [X]% field accuracy and a [Y]% false-accept rate on a [N]-input synthetic eval.
- Eliminated duplicate-proof double entries under [N] parallel submissions using a partial unique index and transactional re-insert (1 original, [N-1] flagged).
- Delivered budget, trend, day-of-week and time-of-day analytics through indexed PostgreSQL aggregations, deployed on a 100% free tier (Vercel, Render, Neon, Cloudinary).
