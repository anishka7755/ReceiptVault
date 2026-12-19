-- Remembers when a refresh token was exchanged for a new one. A very recent exchange can be
-- repeated (a lost reply, a second tab); an old one means the token was copied.
ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS rotated_at timestamptz;
CREATE INDEX IF NOT EXISTS refresh_tokens_user_idx ON refresh_tokens (user_id);
