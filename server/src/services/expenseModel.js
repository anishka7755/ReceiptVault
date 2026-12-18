export const EXPENSE_SELECT_COLS = `
  e.id,
  e.amount,
  e.currency,
  e.merchant,
  e.merchant_key,
  e.category_id,
  c.name AS category_name,
  c.color AS category_color,
  e.category_source,
  e.note,
  to_char(e.expense_date, 'YYYY-MM-DD') AS expense_date,
  to_char(e.expense_time, 'HH24:MI') AS expense_time,
  e.logged_at,
  e.source,
  e.has_proof,
  e.status,
  e.review_reason,
  e.review_reasons,
  e.duplicate_of,
  e.dup_override,
  e.updated_at
`;

export function formatExpense(row) {
  if (!row) return null;
  return {
    id: row.id,
    amount: row.amount ?? null,
    currency: row.currency,
    merchant: row.merchant ?? null,
    category: row.category_id
      ? {
          id: row.category_id,
          name: row.category_name,
          color: row.category_color ?? null,
        }
      : null,
    categorySource: row.category_source ?? null,
    note: row.note ?? null,
    expenseDate: row.expense_date ?? null,
    expenseTime: row.expense_time ?? null,
    loggedAt: row.logged_at,
    source: row.source,
    hasProof: Boolean(row.has_proof),
    status: row.status,
    reviewReason: row.review_reason ?? null,
    reviewReasons: Array.isArray(row.review_reasons) ? row.review_reasons : [],
    duplicateOf: row.duplicate_of ?? null,
    updatedAt: row.updated_at,
  };
}

export async function acquireUserLock(client, userId) {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [userId]);
}

export async function insertExpenseEvent(client, { expenseId, userId, event, detail = null }) {
  await client.query(
    `INSERT INTO expense_events (expense_id, user_id, event, detail)
     VALUES ($1, $2, $3, $4)`,
    [expenseId, userId, event, detail ? JSON.stringify(detail) : null],
  );
}

/**
 * What counts towards totals: everything except a suspected duplicate whose earlier entry still
 * exists, because that would count one payment twice. Entries in Review count too ("pending").
 */
export const COUNTS_TOWARDS_TOTALS = `(e.status <> 'DUPLICATE_FLAGGED' OR e.duplicate_of IS NULL)`;
export const IS_PENDING = `e.status <> 'LOGGED'`;
