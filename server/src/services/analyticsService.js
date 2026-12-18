import { getPool } from '../db/pool.js';
import { AppError } from '../middleware/errors.js';
import { getZonedParts } from '../rules/date.js';

const VALID_PERIODS = new Set(['this_month', 'past_week', 'past_month', 'all']);
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function parsePaise(value) {
  const str = String(value ?? '0').trim();
  const negative = str.startsWith('-');
  const unsigned = negative ? str.slice(1) : str;
  const [wholePart = '0', fracPart = ''] = unsigned.split('.');
  const paise = BigInt(wholePart || '0') * 100n + BigInt(fracPart.padEnd(2, '0').slice(0, 2));
  return negative ? -paise : paise;
}

function formatPaise(paise) {
  const negative = paise < 0n;
  const abs = negative ? -paise : paise;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole}.${frac}`;
}

function addDaysYmd(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

async function getUserTimezone(pool, userId) {
  const res = await pool.query('SELECT timezone FROM users WHERE id = $1', [userId]);
  return res.rows[0]?.timezone || 'Asia/Kolkata';
}

function getTodayYmd(timezone) {
  try {
    const parts = getZonedParts(new Date(), timezone);
    return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
  } catch {
    const parts = getZonedParts(new Date(), 'Asia/Kolkata');
    return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
  }
}

function resolveMonth(monthParam, todayYmd) {
  const monthStr = monthParam ? String(monthParam).trim() : todayYmd.slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthStr)) {
    throw new AppError(400, 'VALIDATION', 'Month must be in YYYY-MM format.', {
      month: 'Month must be in YYYY-MM format.',
    });
  }
  const [yearStr, mmStr] = monthStr.split('-');
  const year = Number(yearStr);
  const monthNum = Number(mmStr);
  const daysInMonth = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  return {
    monthStr,
    year,
    monthNum,
    daysInMonth,
    monthStart: `${monthStr}-01`,
    monthEnd: `${monthStr}-${pad2(daysInMonth)}`,
  };
}

function validateOptionalDate(value, field) {
  if (value === undefined || value === null || value === '') return null;
  const trimmed = String(value).trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(trimmed)) {
    throw new AppError(400, 'VALIDATION', `Invalid ${field} date. Use YYYY-MM-DD.`, {
      [field]: `Invalid ${field} date. Use YYYY-MM-DD.`,
    });
  }
  return trimmed;
}

export async function getSummary(userId, { period = 'this_month', month } = {}) {
  const normalizedPeriod = period || 'this_month';
  if (!VALID_PERIODS.has(normalizedPeriod)) {
    throw new AppError(400, 'VALIDATION', 'Invalid period filter.', {
      period: 'Period must be this_month, past_week, past_month, or all.',
    });
  }

  const pool = getPool();
  const timezone = await getUserTimezone(pool, userId);
  const todayYmd = getTodayYmd(timezone);
  const { monthStr, monthStart, monthEnd } = resolveMonth(month, todayYmd);

  let periodWhere = '';
  const periodParams = [userId];
  if (normalizedPeriod === 'this_month') {
    periodWhere = 'AND expense_date >= $2::date AND expense_date <= $3::date';
    periodParams.push(monthStart, monthEnd);
  } else if (normalizedPeriod === 'past_week') {
    periodWhere = 'AND expense_date >= $2::date AND expense_date <= $3::date';
    periodParams.push(addDaysYmd(todayYmd, -6), todayYmd);
  } else if (normalizedPeriod === 'past_month') {
    periodWhere = 'AND expense_date >= $2::date AND expense_date <= $3::date';
    periodParams.push(addDaysYmd(todayYmd, -29), todayYmd);
  }

  const [periodRes, reviewRes, waitingRes, catRes, uncatRes, recentRes] = await Promise.all([
    pool.query(
      `SELECT COALESCE(SUM(amount), 0)::numeric(12,2)::text AS spent,
              COUNT(*)::int AS entry_count,
              COUNT(*) FILTER (WHERE has_proof)::int AS proof_count
       FROM expenses
       WHERE user_id = $1 AND status = 'LOGGED' ${periodWhere}`,
      periodParams,
    ),
    pool.query(
      `SELECT COUNT(*)::int AS review_count
       FROM expenses
       WHERE user_id = $1 AND status <> 'LOGGED'`,
      [userId],
    ),
    // Not confirmed, so never part of spent. Possible duplicates are left out, and an entry
    // with no date could belong to any period.
    pool.query(
      `SELECT COALESCE(SUM(amount), 0)::numeric(12,2)::text AS amount,
              COUNT(*) FILTER (WHERE amount IS NULL)::int AS without_amount
       FROM expenses
       WHERE user_id = $1 AND status = 'NEEDS_REVIEW'
         AND (expense_date IS NULL OR (true ${periodWhere}))`,
      periodParams,
    ),
    pool.query(
      `SELECT c.id, c.name, c.color,
              b.limit_amount::numeric(12,2)::text AS limit_amount,
              COALESCE(SUM(e.amount), 0)::numeric(12,2)::text AS spent
       FROM categories c
       LEFT JOIN budgets b
         ON b.category_id = c.id AND b.user_id = c.user_id AND b.month = $2::date
       LEFT JOIN expenses e
         ON e.category_id = c.id AND e.user_id = c.user_id
         AND e.status = 'LOGGED'
         AND e.expense_date >= $2::date AND e.expense_date <= $3::date
       WHERE c.user_id = $1
       GROUP BY c.id, c.name, c.color, b.limit_amount
       ORDER BY c.name ASC`,
      [userId, monthStart, monthEnd],
    ),
    pool.query(
      `SELECT COALESCE(SUM(amount), 0)::numeric(12,2)::text AS spent
       FROM expenses
       WHERE user_id = $1 AND status = 'LOGGED' AND category_id IS NULL
         AND expense_date >= $2::date AND expense_date <= $3::date`,
      [userId, monthStart, monthEnd],
    ),
    pool.query(
      `SELECT e.id, e.amount::numeric(12,2)::text AS amount, e.merchant,
              to_char(e.expense_date, 'YYYY-MM-DD') AS expense_date,
              e.has_proof, c.name AS category_name
       FROM expenses e
       LEFT JOIN categories c ON c.id = e.category_id AND c.user_id = e.user_id
       WHERE e.user_id = $1 AND e.status = 'LOGGED'
       ORDER BY e.expense_date DESC, e.logged_at DESC
       LIMIT 3`,
      [userId],
    ),
  ]);

  const periodRow = periodRes.rows[0];
  const entryCount = periodRow.entry_count;
  const proofPercent = entryCount === 0 ? 0 : Math.round((periodRow.proof_count * 100) / entryCount);

  const categories = catRes.rows.map((row) => ({
    id: row.id,
    name: row.name,
    color: row.color || null,
    spent: row.spent,
    limit: row.limit_amount || null,
  }));

  categories.push({
    id: null,
    name: 'Uncategorized',
    color: null,
    spent: uncatRes.rows[0]?.spent || '0.00',
    limit: null,
  });

  let budgetTotalPaise = 0n;
  let budgetedSpentPaise = 0n;
  for (const cat of categories) {
    if (cat.limit !== null) {
      budgetTotalPaise += parsePaise(cat.limit);
      budgetedSpentPaise += parsePaise(cat.spent);
    }
  }

  const recentEntries = recentRes.rows.map((row) => ({
    id: row.id,
    amount: row.amount,
    merchant: row.merchant || null,
    category: row.category_name || 'Uncategorized',
    expenseDate: row.expense_date,
    hasProof: Boolean(row.has_proof),
  }));

  return {
    period: normalizedPeriod,
    month: monthStr,
    spent: periodRow.spent,
    budgetTotal: formatPaise(budgetTotalPaise),
    budgetRemaining: formatPaise(budgetTotalPaise - budgetedSpentPaise),
    proofPercent,
    entryCount,
    reviewCount: reviewRes.rows[0]?.review_count || 0,
    waiting: {
      amount: waitingRes.rows[0].amount,
      withoutAmount: waitingRes.rows[0].without_amount,
    },
    categories,
    recentEntries,
  };
}

export async function getTrends(userId, { month } = {}) {
  const pool = getPool();
  const timezone = await getUserTimezone(pool, userId);
  const todayYmd = getTodayYmd(timezone);
  const { monthStr, year, monthNum, daysInMonth, monthStart, monthEnd } = resolveMonth(month, todayYmd);

  const sixMonthKeys = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const dt = new Date(Date.UTC(year, monthNum - 1 - offset, 1));
    sixMonthKeys.push(`${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}`);
  }
  const sixMonthsStart = `${sixMonthKeys[0]}-01`;

  const [dailyRes, monthlyRes] = await Promise.all([
    pool.query(
      `SELECT to_char(expense_date, 'YYYY-MM-DD') AS date,
              COALESCE(SUM(amount), 0)::numeric(12,2)::text AS total
       FROM expenses
       WHERE user_id = $1 AND status = 'LOGGED'
         AND expense_date >= $2::date AND expense_date <= $3::date
       GROUP BY expense_date
       ORDER BY expense_date ASC`,
      [userId, monthStart, monthEnd],
    ),
    pool.query(
      `SELECT to_char(date_trunc('month', expense_date), 'YYYY-MM') AS month,
              COALESCE(SUM(amount), 0)::numeric(12,2)::text AS total
       FROM expenses
       WHERE user_id = $1 AND status = 'LOGGED'
         AND expense_date >= $2::date AND expense_date <= $3::date
       GROUP BY date_trunc('month', expense_date)
       ORDER BY date_trunc('month', expense_date) ASC`,
      [userId, sixMonthsStart, monthEnd],
    ),
  ]);

  const dailyMap = new Map(dailyRes.rows.map((r) => [r.date, r.total]));
  const daily = [];
  for (let d = 1; d <= daysInMonth; d += 1) {
    const dateKey = `${monthStr}-${pad2(d)}`;
    daily.push({ date: dateKey, total: dailyMap.get(dateKey) || '0.00' });
  }

  const monthlyMap = new Map(monthlyRes.rows.map((r) => [r.month, r.total]));
  const monthly = sixMonthKeys.map((m) => ({
    month: m,
    total: monthlyMap.get(m) || '0.00',
  }));

  return {
    month: monthStr,
    daily,
    monthly,
  };
}

export async function getPatterns(userId, { from, to } = {}) {
  const fromDate = validateOptionalDate(from, 'from');
  const toDate = validateOptionalDate(to, 'to');

  const params = [userId];
  const conditions = [`user_id = $1`, `status = 'LOGGED'`];
  if (fromDate) {
    params.push(fromDate);
    conditions.push(`expense_date >= $${params.length}::date`);
  }
  if (toDate) {
    params.push(toDate);
    conditions.push(`expense_date <= $${params.length}::date`);
  }
  const whereClause = conditions.join(' AND ');

  const pool = getPool();
  const [dowRes, todRes] = await Promise.all([
    pool.query(
      `SELECT EXTRACT(ISODOW FROM expense_date)::int AS dow,
              COALESCE(SUM(amount), 0)::numeric(12,2)::text AS total
       FROM expenses
       WHERE ${whereClause}
       GROUP BY dow`,
      params,
    ),
    pool.query(
      `SELECT CASE
                WHEN expense_time IS NULL THEN 'unknown'
                WHEN EXTRACT(HOUR FROM expense_time) BETWEEN 5 AND 11 THEN 'morning'
                WHEN EXTRACT(HOUR FROM expense_time) BETWEEN 12 AND 16 THEN 'afternoon'
                WHEN EXTRACT(HOUR FROM expense_time) BETWEEN 17 AND 20 THEN 'evening'
                ELSE 'night'
              END AS bucket,
              COALESCE(SUM(amount), 0)::numeric(12,2)::text AS total
       FROM expenses
       WHERE ${whereClause}
       GROUP BY bucket`,
      params,
    ),
  ]);

  const dowMap = new Map(dowRes.rows.map((r) => [r.dow, r.total]));
  const dayOfWeek = DAY_NAMES.map((day, idx) => ({
    day,
    total: dowMap.get(idx + 1) || '0.00',
  }));

  const todMap = new Map(todRes.rows.map((r) => [r.bucket, r.total]));
  const timeOfDay = {
    morning: todMap.get('morning') || '0.00',
    afternoon: todMap.get('afternoon') || '0.00',
    evening: todMap.get('evening') || '0.00',
    night: todMap.get('night') || '0.00',
    unknown: todMap.get('unknown') || '0.00',
  };

  return { dayOfWeek, timeOfDay };
}
