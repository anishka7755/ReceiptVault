import bcrypt from 'bcrypt';
import { getPool } from '../db/pool.js';
import { AppError } from '../middleware/errors.js';
import { acquireUserLock } from './expenseModel.js';

const DELETE_BATCH = 5;
const COLUMN_BY_FIELD = {
  timezone: 'timezone',
  displayName: 'display_name',
  suggestionsEnabled: 'suggestions_enabled',
  habitsEnabled: 'habits_enabled',
};
const SETTINGS_COLUMNS = 'timezone, currency, display_name, suggestions_enabled, habits_enabled';

function formatSettings(row) {
  if (!row) throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
  return {
    timezone: row.timezone,
    currency: row.currency,
    displayName: row.display_name,
    suggestionsEnabled: row.suggestions_enabled,
    habitsEnabled: row.habits_enabled,
  };
}

export async function getSettings(userId) {
  const res = await getPool().query(`SELECT ${SETTINGS_COLUMNS} FROM users WHERE id = $1`, [
    userId,
  ]);
  return formatSettings(res.rows[0]);
}

export async function updateSettings(userId, changes) {
  const fields = Object.keys(COLUMN_BY_FIELD).filter((field) => changes[field] !== undefined);
  if (fields.length === 0) return getSettings(userId);
  const assignments = fields.map((field, i) => `${COLUMN_BY_FIELD[field]} = $${i + 2}`);
  const res = await getPool().query(
    `UPDATE users SET ${assignments.join(', ')} WHERE id = $1 RETURNING ${SETTINGS_COLUMNS}`,
    [userId, ...fields.map((field) => changes[field])],
  );
  return formatSettings(res.rows[0]);
}

async function deletePhotos(ids, storageClient) {
  for (let i = 0; i < ids.length; i += DELETE_BATCH) {
    const results = await Promise.allSettled(
      ids.slice(i, i + DELETE_BATCH).map((id) => storageClient.destroy(id)),
    );
    if (results.some((result) => result.status === 'rejected')) {
      throw new AppError(
        502,
        'UPLOAD_FAILED',
        'Some receipt photos could not be deleted, so your account is still here. Please try again.',
      );
    }
  }
}

/**
 * Deletes every receipt photo, then the account. Every other table cascades from users.
 * The lock keeps new entries out meanwhile. If a photo fails, all rows stay so it can be retried.
 */
export async function deleteAccount(userId, password, { storageClient }) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await acquireUserLock(client, userId);

    const user = await client.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
    if (user.rowCount === 0) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
    }
    if (!(await bcrypt.compare(password, user.rows[0].password_hash))) {
      const message = 'That password is not right.';
      throw new AppError(400, 'VALIDATION', message, { password: message });
    }

    const proofs = await client.query(
      `SELECT DISTINCT proof_public_id AS id FROM expenses
       WHERE user_id = $1 AND proof_public_id IS NOT NULL`,
      [userId],
    );
    await deletePhotos(
      proofs.rows.map((row) => row.id),
      storageClient,
    );
    await client.query('DELETE FROM users WHERE id = $1', [userId]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
