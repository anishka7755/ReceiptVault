-- ReceiptVault schema (PostgreSQL 15+, Neon). Run on an empty database.
-- Changes from the original spec are tagged with IDs from 01_SPEC_CHANGES.md.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;  -- Q1

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  display_name text,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  currency char(3) NOT NULL DEFAULT 'INR',
  suggestions_enabled boolean NOT NULL DEFAULT true,  -- S7
  habits_enabled boolean NOT NULL DEFAULT true,       -- S7
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE refresh_tokens (                          -- S7
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  rotated_at timestamptz,                              -- 002: exchanged for a new token
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  color text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)                                 -- S6
);
CREATE UNIQUE INDEX categories_user_name_uq ON categories (user_id, lower(name));

CREATE TABLE budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id uuid NOT NULL,
  month date NOT NULL CHECK (EXTRACT(DAY FROM month) = 1),
  limit_amount numeric(12,2) NOT NULL CHECK (limit_amount > 0),
  UNIQUE (user_id, category_id, month),
  FOREIGN KEY (category_id, user_id)
    REFERENCES categories (id, user_id) ON DELETE CASCADE
);

CREATE TABLE expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id uuid,
  category_source text CHECK (category_source IN ('model','habit','user')),
  amount numeric(12,2) CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'INR',
  merchant text,
  merchant_key text,                                   -- S7 normalized
  note text,
  expense_date date,
  expense_time time,
  logged_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL
    CHECK (source IN ('upload','text','voice','manual','suggestion')),
  has_proof boolean NOT NULL DEFAULT false,
  proof_url text,  -- internal only; never sent to clients (L2)
  proof_public_id text,
  image_sha256 char(64),
  status text NOT NULL DEFAULT 'LOGGED'
    CHECK (status IN ('LOGGED','NEEDS_REVIEW','DUPLICATE_FLAGGED')),
  review_reason text,
  review_reasons text[] NOT NULL DEFAULT '{}',         -- S5
  duplicate_of uuid,
  dup_override boolean NOT NULL DEFAULT false,         -- S1
  raw_input text,
  search_text text GENERATED ALWAYS AS (lower(
    coalesce(merchant,'') || ' ' || coalesce(note,'') || ' ' ||
    coalesce(raw_input,''))) STORED,                    -- Q1
  extraction jsonb,
  prompt_version text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id),
  FOREIGN KEY (category_id, user_id)
    REFERENCES categories (id, user_id) ON DELETE SET NULL (category_id),
  FOREIGN KEY (duplicate_of, user_id)
    REFERENCES expenses (id, user_id) ON DELETE SET NULL (duplicate_of),
  CONSTRAINT logged_needs_core CHECK
    (status <> 'LOGGED' OR (amount IS NOT NULL AND expense_date IS NOT NULL)),
  CONSTRAINT proof_consistent CHECK (has_proof = (proof_url IS NOT NULL))
);

CREATE INDEX exp_user_date_idx ON expenses (user_id, expense_date DESC)
  WHERE status = 'LOGGED';
CREATE INDEX exp_user_cat_date_idx ON expenses (user_id, category_id, expense_date)
  WHERE status = 'LOGGED';
CREATE INDEX exp_user_review_idx ON expenses (user_id, logged_at DESC)
  WHERE status <> 'LOGGED';
CREATE UNIQUE INDEX exp_user_hash_uq ON expenses (user_id, image_sha256)
  WHERE image_sha256 IS NOT NULL AND status <> 'DUPLICATE_FLAGGED'
    AND NOT dup_override;
CREATE INDEX exp_neardup_idx ON expenses (user_id, amount, expense_date);
CREATE INDEX exp_habit_idx ON expenses (user_id, merchant_key, expense_date)
  WHERE status = 'LOGGED';

CREATE INDEX exp_search_trgm ON expenses USING gin (search_text gin_trgm_ops);
CREATE INDEX exp_user_all_idx ON expenses (user_id, expense_date DESC, logged_at DESC);

CREATE TABLE expense_events (                          -- S7 history
  id bigserial PRIMARY KEY,
  expense_id uuid NOT NULL,
  user_id uuid NOT NULL,
  event text NOT NULL,
  detail jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (expense_id, user_id)
    REFERENCES expenses (id, user_id) ON DELETE CASCADE
);
CREATE INDEX events_expense_idx ON expense_events (expense_id, created_at);

CREATE TABLE habit_prefs (                             -- S7
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  merchant_key text NOT NULL,
  forgotten_at timestamptz,
  never_suggest boolean NOT NULL DEFAULT false,
  snoozed_until date,
  PRIMARY KEY (user_id, merchant_key)
);
