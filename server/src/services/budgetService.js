import { getPool } from '../db/pool.js';
import { AppError } from '../middleware/errors.js';

function getMaxAmountPaise() {
  const maxRupees = Number.parseInt(process.env.MAX_AMOUNT || '1000000', 10);
  return (Number.isFinite(maxRupees) && maxRupees > 0 ? maxRupees : 1000000) * 100;
}

export function parseMoneyToDecimalString(raw) {
  const str = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  if (!/^\d+(\.\d{1,2})?$/.test(str)) {
    throw new AppError(400, 'VALIDATION', 'Enter a valid amount.', {
      limit: 'Enter a valid amount.',
    });
  }
  const [wholePart, fracPart = ''] = str.split('.');
  const paise = BigInt(wholePart) * 100n + BigInt(fracPart.padEnd(2, '0'));
  if (paise <= 0n) {
    throw new AppError(400, 'VALIDATION', 'Budget limit must be greater than zero.', {
      limit: 'Budget limit must be greater than zero.',
    });
  }
  const maxPaise = BigInt(getMaxAmountPaise());
  if (paise > maxPaise) {
    throw new AppError(400, 'VALIDATION', 'Budget limit is too large.', {
      limit: 'Budget limit is too large.',
    });
  }
  const whole = paise / 100n;
  const frac = (paise % 100n).toString().padStart(2, '0');
  return `${whole}.${frac}`;
}

export function normalizeMonth(monthParam) {
  if (!monthParam) {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    return { monthStr: `${yyyy}-${mm}`, monthDate: `${yyyy}-${mm}-01` };
  }
  const trimmed = String(monthParam).trim();
  if (!/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(trimmed)) {
    throw new AppError(400, 'VALIDATION', 'Month must be in YYYY-MM format.', {
      month: 'Month must be in YYYY-MM format.',
    });
  }
  return { monthStr: trimmed, monthDate: `${trimmed}-01` };
}

function formatBudget(row) {
  return {
    id: row.id,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryColor: row.category_color,
    month: row.month,
    limit: String(row.limit_amount),
  };
}

export async function listBudgets(userId, monthParam) {
  const { monthStr, monthDate } = normalizeMonth(monthParam);
  const pool = getPool();
  const res = await pool.query(
    `SELECT b.id, b.category_id, to_char(b.month, 'YYYY-MM') AS month, b.limit_amount,
            c.name AS category_name, c.color AS category_color
     FROM budgets b
     JOIN categories c ON c.id = b.category_id AND c.user_id = b.user_id
     WHERE b.user_id = $1 AND b.month = $2::date
     ORDER BY c.name ASC`,
    [userId, monthDate],
  );
  return {
    month: monthStr,
    budgets: res.rows.map(formatBudget),
  };
}

export async function upsertBudget(userId, { categoryId, month, limit }) {
  const { monthDate } = normalizeMonth(month);
  const limitDecimal = parseMoneyToDecimalString(limit);
  const pool = getPool();

  const catRes = await pool.query(
    `SELECT id, name, color
     FROM categories
     WHERE id = $1 AND user_id = $2`,
    [categoryId, userId],
  );
  if (catRes.rowCount === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Category not found.');
  }

  const res = await pool.query(
    `INSERT INTO budgets (user_id, category_id, month, limit_amount)
     VALUES ($1, $2, $3::date, $4::numeric)
     ON CONFLICT (user_id, category_id, month)
     DO UPDATE SET limit_amount = EXCLUDED.limit_amount
     RETURNING id, category_id, to_char(month, 'YYYY-MM') AS month, limit_amount`,
    [userId, categoryId, monthDate, limitDecimal],
  );

  const row = res.rows[0];
  return formatBudget({
    ...row,
    category_name: catRes.rows[0].name,
    category_color: catRes.rows[0].color,
  });
}

export async function deleteBudget(userId, budgetId) {
  const pool = getPool();
  const res = await pool.query(
    `DELETE FROM budgets
     WHERE id = $1 AND user_id = $2`,
    [budgetId, userId],
  );
  if (res.rowCount === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Budget not found.');
  }
}
