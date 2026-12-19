import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { getPool } from '../db/pool.js';
import { AppError } from '../middleware/errors.js';
import { getJwtSecret } from '../middleware/auth.js';

export const REFRESH_COOKIE_NAME = 'rv_refresh';

const DEFAULT_CATEGORIES = [
  { name: 'Food', color: '#2A4E34' },
  { name: 'Transport', color: '#1F6B35' },
  { name: 'Shopping', color: '#5A7D36' },
  { name: 'Bills', color: '#A53C02' },
  { name: 'Education', color: '#163A22' },
  { name: 'Other', color: '#424842' },
];

const BCRYPT_ROUNDS = process.env.NODE_ENV === 'test' ? 4 : 12;
// Compared when the email is unknown, so the answer takes as long as for a real account
const UNKNOWN_USER_HASH = bcrypt.hashSync(crypto.randomUUID(), BCRYPT_ROUNDS);
// A refresh can be repeated this soon after the first: a lost reply, or a second tab
const REPEAT_WINDOW_SECONDS = 30;

function getAccessTokenTtl() {
  return process.env.ACCESS_TOKEN_TTL || '15m';
}

function getRefreshTokenDays() {
  const parsed = Number.parseInt(process.env.REFRESH_TOKEN_DAYS || '14', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 14;
}

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function signAccessToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email },
    getJwtSecret(),
    { expiresIn: getAccessTokenTtl() },
  );
}

function formatUser(row) {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    timezone: row.timezone,
    currency: row.currency,
    suggestionsEnabled: row.suggestions_enabled,
    habitsEnabled: row.habits_enabled,
    createdAt: row.created_at,
  };
}

export function getRefreshCookieOptions() {
  const days = getRefreshTokenDays();
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: days * 24 * 60 * 60 * 1000,
  };
}

export function extractRefreshCookie(cookieHeader) {
  if (!cookieHeader || typeof cookieHeader !== 'string') {
    return null;
  }
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIndex = part.indexOf('=');
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key === REFRESH_COOKIE_NAME) {
      return decodeURIComponent(part.slice(eqIndex + 1).trim());
    }
  }
  return null;
}

async function insertRefreshToken(client, userId) {
  const rawToken = crypto.randomBytes(48).toString('hex');
  const tokenHash = hashToken(rawToken);
  const days = getRefreshTokenDays();
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

  await client.query('DELETE FROM refresh_tokens WHERE user_id = $1 AND expires_at < now()', [userId]);
  await client.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, tokenHash, expiresAt],
  );

  return rawToken;
}

export async function registerUser({ email, password, displayName }) {
  const normalizedEmail = email.trim().toLowerCase();
  const cleanedName = displayName ? displayName.trim() : null;
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const userRes = await client.query(
      `INSERT INTO users (email, password_hash, display_name)
       VALUES ($1, $2, $3)
       RETURNING id, email, display_name, timezone, currency, suggestions_enabled, habits_enabled, created_at`,
      [normalizedEmail, passwordHash, cleanedName || null],
    );

    const userRow = userRes.rows[0];

    for (const cat of DEFAULT_CATEGORIES) {
      await client.query(
        `INSERT INTO categories (user_id, name, color)
         VALUES ($1, $2, $3)`,
        [userRow.id, cat.name, cat.color],
      );
    }

    const refreshToken = await insertRefreshToken(client, userRow.id);
    await client.query('COMMIT');

    const user = formatUser(userRow);
    const accessToken = signAccessToken(user);
    return { user, accessToken, refreshToken };
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      throw new AppError(409, 'CONFLICT', 'An account with this email already exists.', {
        email: 'An account with this email already exists.',
      });
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function loginUser({ email, password }) {
  const normalizedEmail = email.trim().toLowerCase();
  const pool = getPool();

  const res = await pool.query(
    `SELECT id, email, password_hash, display_name, timezone, currency, suggestions_enabled, habits_enabled, created_at
     FROM users
     WHERE email = $1`,
    [normalizedEmail],
  );

  const row = res.rows[0];
  const valid = await bcrypt.compare(password, row?.password_hash ?? UNKNOWN_USER_HASH);
  if (!row || !valid) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Invalid email or password.');
  }

  const refreshToken = await insertRefreshToken(pool, row.id);
  const user = formatUser(row);
  const accessToken = signAccessToken(user);

  return { user, accessToken, refreshToken };
}

export async function refreshSession(rawRefreshToken) {
  if (!rawRefreshToken) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
  }

  const tokenHash = hashToken(rawRefreshToken);
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const tokenRes = await client.query(
      `SELECT user_id, revoked_at IS NULL AS is_active,
              rotated_at > now() - make_interval(secs => $2) AS is_repeat,
              rotated_at IS NOT NULL AS was_rotated
       FROM refresh_tokens WHERE token_hash = $1 AND expires_at > now() FOR UPDATE`,
      [tokenHash, REPEAT_WINDOW_SECONDS],
    );
    const token = tokenRes.rows[0];
    if (!token?.is_active && !token?.is_repeat) {
      // An exchanged token coming back much later was probably copied: end every session
      if (token?.was_rotated) {
        await client.query(
          'UPDATE refresh_tokens SET revoked_at = now(), rotated_at = NULL WHERE user_id = $1',
          [token.user_id],
        );
      }
      await client.query('COMMIT');
      throw new AppError(401, 'UNAUTHENTICATED', 'Session expired. Please sign in again.');
    }
    if (token.is_active) {
      await client.query(
        'UPDATE refresh_tokens SET revoked_at = now(), rotated_at = now() WHERE token_hash = $1',
        [tokenHash],
      );
    }
    const userId = token.user_id;
    const userRes = await client.query(
      `SELECT id, email, display_name, timezone, currency, suggestions_enabled, habits_enabled, created_at
       FROM users
       WHERE id = $1`,
      [userId],
    );

    if (userRes.rowCount === 0) {
      await client.query('ROLLBACK');
      throw new AppError(401, 'UNAUTHENTICATED', 'Session expired. Please sign in again.');
    }

    const newRefreshToken = await insertRefreshToken(client, userId);
    await client.query('COMMIT');

    const user = formatUser(userRes.rows[0]);
    const accessToken = signAccessToken(user);
    return { user, accessToken, refreshToken: newRefreshToken };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function logoutSession(rawRefreshToken) {
  if (!rawRefreshToken) {
    return;
  }
  const tokenHash = hashToken(rawRefreshToken);
  const pool = getPool();
  // Also close the repeat window, or the token exchanged just before could start a session again
  await pool.query(
    `UPDATE refresh_tokens
     SET revoked_at = COALESCE(revoked_at, now()),
         rotated_at = rotated_at - make_interval(secs => $2)
     WHERE token_hash = $1
        OR (rotated_at IS NOT NULL
            AND user_id = (SELECT user_id FROM refresh_tokens WHERE token_hash = $1))`,
    [tokenHash, REPEAT_WINDOW_SECONDS],
  );
}

export async function getUserById(userId) {
  const pool = getPool();
  const res = await pool.query(
    `SELECT id, email, display_name, timezone, currency, suggestions_enabled, habits_enabled, created_at
     FROM users
     WHERE id = $1`,
    [userId],
  );
  if (res.rowCount === 0) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
  }
  return formatUser(res.rows[0]);
}
