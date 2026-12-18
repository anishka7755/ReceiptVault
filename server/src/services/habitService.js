import { getPool } from '../db/pool.js';
import { AppError } from '../middleware/errors.js';
import { addDaysYmd, getTodayYmd } from '../rules/date.js';
import { findSuggestions, findUsualAmount, groupBy } from '../rules/habits.js';
import { findNearDuplicate, insertExpenseWithSavepoint } from './duplicates.js';
import {
  EXPENSE_SELECT_COLS,
  acquireUserLock,
  formatExpense,
  insertExpenseEvent,
} from './expenseModel.js';
import { buildReply } from './replyBuilder.js';

// Logged rows of one user, without those from before the user pressed Forget.
const REMEMBERED_ROWS = `
  FROM expenses e
  LEFT JOIN habit_prefs p ON p.user_id = e.user_id AND p.merchant_key = e.merchant_key
  LEFT JOIN categories c ON c.id = e.category_id AND c.user_id = e.user_id
  WHERE e.user_id = $1
    AND e.status = 'LOGGED'
    AND e.merchant_key IS NOT NULL
    AND (p.forgotten_at IS NULL OR e.logged_at > p.forgotten_at)`;

const NEWEST_FIRST = 'e.expense_date DESC, e.logged_at DESC, e.id';

async function loadSwitches(db, userId) {
  const res = await db.query(
    'SELECT timezone, currency, habits_enabled, suggestions_enabled FROM users WHERE id = $1',
    [userId],
  );
  const user = res.rows[0];
  return {
    today: getTodayYmd(user?.timezone),
    timezone: user?.timezone,
    currency: user?.currency,
    habitsEnabled: Boolean(user?.habits_enabled),
    suggestionsEnabled: Boolean(user?.habits_enabled && user?.suggestions_enabled),
  };
}

/** The latest category the user chose for this shop, or null. */
export async function findRememberedCategory(db, userId, merchantKey) {
  if (!merchantKey) return null;
  const { habitsEnabled } = await loadSwitches(db, userId);
  if (!habitsEnabled) return null;
  const res = await db.query(
    `SELECT e.category_id ${REMEMBERED_ROWS}
       AND e.merchant_key = $2 AND e.category_source = 'user' AND e.category_id IS NOT NULL
     ORDER BY e.updated_at DESC, e.id LIMIT 1`,
    [userId, merchantKey],
  );
  return res.rows[0]?.category_id ?? null;
}

/** Map of merchant_key to usual amount for the given shops. */
export async function findUsualAmounts(db, userId, merchantKeys) {
  const usual = new Map();
  const keys = [...new Set(merchantKeys.filter(Boolean))];
  if (keys.length === 0) return usual;
  const { habitsEnabled } = await loadSwitches(db, userId);
  if (!habitsEnabled) return usual;
  const res = await db.query(
    `SELECT merchant_key, amount FROM (
       SELECT e.merchant_key, e.amount,
              row_number() OVER (PARTITION BY e.merchant_key ORDER BY ${NEWEST_FIRST}) AS position
       ${REMEMBERED_ROWS} AND e.merchant_key = ANY($2::text[])
     ) recent WHERE position <= 5 ORDER BY merchant_key, position`,
    [userId, keys],
  );
  for (const [key, rows] of groupBy(res.rows, (row) => row.merchant_key)) {
    const amount = findUsualAmount(rows);
    if (amount) usual.set(key, amount);
  }
  return usual;
}

async function computeSuggestions(db, userId, today) {
  // Three full calendar months back covers both the monthly and the 7-day rule.
  const since = `${addDaysYmd(`${today.slice(0, 7)}-01`, -80).slice(0, 7)}-01`;
  const res = await db.query(
    `SELECT e.merchant_key, e.merchant, e.amount, e.category_id, c.name AS category_name,
            to_char(e.expense_date, 'YYYY-MM-DD') AS expense_date
     ${REMEMBERED_ROWS}
       AND e.expense_date BETWEEN $2::date AND $3::date
       AND NOT coalesce(p.never_suggest, false)
       AND (p.snoozed_until IS NULL OR p.snoozed_until < $3::date)
     ORDER BY ${NEWEST_FIRST}`,
    [userId, since, today],
  );
  return findSuggestions(res.rows, today);
}

export async function listSuggestions(userId) {
  const pool = getPool();
  const { today, suggestionsEnabled } = await loadSwitches(pool, userId);
  if (!suggestionsEnabled) return { enabled: false, items: [] };
  const suggestions = await computeSuggestions(pool, userId, today);
  return {
    enabled: true,
    items: suggestions.map(({ key, amount, reason, latest }) => ({
      key,
      merchant: latest.merchant,
      amount,
      category: latest.category_name ?? null,
      reason,
    })),
  };
}

async function insertSuggested(client, { userId, user, key, amount, latest }) {
  const duplicateOf = await findNearDuplicate(client, {
    userId,
    merchantKey: key,
    amount,
    expenseDate: user.today,
    sameDayOnly: true,
  });
  const reviewReasons = duplicateOf ? ['NEAR_DUPLICATE'] : [];
  const status = duplicateOf ? 'DUPLICATE_FLAGGED' : 'LOGGED';

  const { expenseId } = await insertExpenseWithSavepoint(client, {
    userId,
    categoryId: latest.category_id,
    categorySource: latest.category_id ? 'habit' : null,
    amountStr: amount,
    currency: user.currency,
    merchant: latest.merchant,
    merchantKey: key,
    note: null,
    expenseDate: user.today,
    expenseTime: null,
    loggedAt: new Date(),
    source: 'suggestion',
    hasProof: false,
    proofUrl: null,
    proofPublicId: null,
    imageSha256: null,
    status,
    reviewReason: reviewReasons[0] ?? null,
    reviewReasons,
    duplicateOfId: duplicateOf?.id ?? null,
    rawInput: null,
    extractionJson: null,
    promptVersion: null,
  });
  await insertExpenseEvent(client, {
    expenseId,
    userId,
    event: 'created',
    detail: { source: 'suggestion', status, reviewReasons, hasProof: false },
  });
  const res = await client.query(
    `SELECT ${EXPENSE_SELECT_COLS}
     FROM expenses e
     LEFT JOIN categories c ON c.id = e.category_id AND c.user_id = e.user_id
     WHERE e.id = $1 AND e.user_id = $2`,
    [expenseId, userId],
  );
  return buildReply({
    expense: formatExpense(res.rows[0]),
    duplicateOf,
    timezone: user.timezone,
  });
}

/** Recomputed under the user's lock, so a double tap can never log the same thing twice. */
export async function acceptSuggestion(userId, key) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await acquireUserLock(client, userId);
    const user = await loadSwitches(client, userId);
    const suggestion =
      user.suggestionsEnabled &&
      (await computeSuggestions(client, userId, user.today)).find((item) => item.key === key);
    if (!suggestion) {
      throw new AppError(409, 'CONFLICT', 'This suggestion is no longer available.');
    }
    const reply = await insertSuggested(client, { userId, user, ...suggestion });
    await client.query('COMMIT');
    return reply;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function assertKnownShop(pool, userId, key) {
  const res = await pool.query(
    'SELECT 1 FROM expenses WHERE user_id = $1 AND merchant_key = $2 LIMIT 1',
    [userId, key],
  );
  if (res.rowCount === 0) throw new AppError(404, 'NOT_FOUND', 'Habit not found.');
}

export async function dismissSuggestion(userId, key, mode) {
  const pool = getPool();
  await assertKnownShop(pool, userId, key);
  const { today } = await loadSwitches(pool, userId);
  const never = mode === 'never';
  await pool.query(
    `INSERT INTO habit_prefs (user_id, merchant_key, never_suggest, snoozed_until)
     VALUES ($1, $2, $3, $4::date)
     ON CONFLICT (user_id, merchant_key) DO UPDATE
     SET never_suggest = habit_prefs.never_suggest OR EXCLUDED.never_suggest,
         snoozed_until = coalesce(EXCLUDED.snoozed_until, habit_prefs.snoozed_until)`,
    [userId, key, never, never ? null : today],
  );
}

export async function forgetHabit(userId, key) {
  const pool = getPool();
  await assertKnownShop(pool, userId, key);
  await pool.query(
    `INSERT INTO habit_prefs (user_id, merchant_key, forgotten_at) VALUES ($1, $2, now())
     ON CONFLICT (user_id, merchant_key) DO UPDATE SET forgotten_at = now()`,
    [userId, key],
  );
}

export async function allowSuggestions(userId, key) {
  const res = await getPool().query(
    'UPDATE habit_prefs SET never_suggest = false WHERE user_id = $1 AND merchant_key = $2',
    [userId, key],
  );
  if (res.rowCount === 0) throw new AppError(404, 'NOT_FOUND', 'Habit not found.');
}

/** Shops with a usual amount or a category the user chose, plus the ones they stopped. */
export async function listHabits(userId) {
  const pool = getPool();
  const [recent, chosen, stopped] = await Promise.all([
    pool.query(
      `SELECT * FROM (
         SELECT e.merchant_key, e.merchant, e.amount, c.name AS category_name,
                to_char(e.expense_date, 'YYYY-MM-DD') AS expense_date,
                row_number() OVER (PARTITION BY e.merchant_key ORDER BY ${NEWEST_FIRST}) AS position
         ${REMEMBERED_ROWS}
       ) recent WHERE position <= 5 ORDER BY merchant_key, position`,
      [userId],
    ),
    pool.query(
      `SELECT DISTINCT ON (e.merchant_key) e.merchant_key, c.name AS category_name
       ${REMEMBERED_ROWS} AND e.category_source = 'user' AND e.category_id IS NOT NULL
       ORDER BY e.merchant_key, e.updated_at DESC, e.id`,
      [userId],
    ),
    pool.query(
      `SELECT p.merchant_key,
              (SELECT e.merchant FROM expenses e
               WHERE e.user_id = p.user_id AND e.merchant_key = p.merchant_key
               ORDER BY e.logged_at DESC LIMIT 1) AS merchant
       FROM habit_prefs p WHERE p.user_id = $1 AND p.never_suggest`,
      [userId],
    ),
  ]);

  const chosenCategory = new Map(chosen.rows.map((r) => [r.merchant_key, r.category_name]));
  const stoppedShops = new Map(stopped.rows.map((r) => [r.merchant_key, r.merchant]));
  const learned = [];
  for (const [key, rows] of groupBy(recent.rows, (row) => row.merchant_key)) {
    const usualAmount = findUsualAmount(rows);
    const neverSuggest = stoppedShops.delete(key);
    if (!usualAmount && !chosenCategory.has(key) && !neverSuggest) continue;
    learned.push({
      lastUsed: rows[0].expense_date,
      item: {
        key,
        merchant: rows[0].merchant,
        category: chosenCategory.get(key) ?? rows[0].category_name ?? null,
        usualAmount,
        neverSuggest,
      },
    });
  }
  learned.sort((a, b) => b.lastUsed.localeCompare(a.lastUsed));

  // Stopped shops whose habits were forgotten stay listed, so the stop can be undone.
  const stoppedOnly = [...stoppedShops].map(([key, merchant]) => ({
    key,
    merchant: merchant ?? key,
    category: null,
    usualAmount: null,
    neverSuggest: true,
  }));
  return { items: [...learned.map(({ item }) => item), ...stoppedOnly] };
}
