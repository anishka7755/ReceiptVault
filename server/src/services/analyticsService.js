import { getPool } from '../db/pool.js';
import { AppError } from '../middleware/errors.js';
import { getZonedParts } from '../rules/date.js';
import { COUNTS_TOWARDS_TOTALS, IS_PENDING } from './expenseModel.js';

const VALID_PERIODS = new Set(['this_month', 'past_week', 'past_month', 'all']);

// Every total reads from these rows. $1 is the user and $2 their timezone.
// An entry with no date yet counts on the day it was added, so no total is thrown off.
const COUNTED = `(
  SELECT e.id, e.user_id, e.category_id, e.merchant, e.amount, e.expense_time, e.has_proof,
         e.logged_at, ${IS_PENDING} AS pending,
         COALESCE(e.expense_date, (e.logged_at AT TIME ZONE $2)::date) AS day
  FROM expenses e
  WHERE e.user_id = $1 AND ${COUNTS_TOWARDS_TOTALS}
) counted`;
const TOTAL = 'COALESCE(SUM(amount), 0)::numeric(14,2)::text AS total';
const PENDING = 'COALESCE(SUM(amount) FILTER (WHERE pending), 0)::numeric(14,2)::text AS pending';
const NOTHING = { total: '0.00', pending: '0.00' };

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
  if (!/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(monthStr)) {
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
  const date = new Date(`${trimmed}T00:00:00Z`);
  const isReal =
    /^(19|20)\d{2}-\d{2}-\d{2}$/.test(trimmed) &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().startsWith(trimmed);
  if (!isReal) {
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

  const base = [userId, timezone];
  const periodStart = {
    this_month: monthStart,
    past_week: addDaysYmd(todayYmd, -6),
    past_month: addDaysYmd(todayYmd, -29),
  }[normalizedPeriod];
  const periodEnd = normalizedPeriod === 'this_month' ? monthEnd : todayYmd;
  const periodWhere = periodStart ? 'WHERE day BETWEEN $3::date AND $4::date' : '';
  const periodParams = periodStart ? [...base, periodStart, periodEnd] : base;

  const [periodRes, reviewRes, catRes, recentRes] = await Promise.all([
    pool.query(
      `SELECT ${TOTAL}, ${PENDING},
              COUNT(amount)::int AS entry_count,
              COUNT(amount) FILTER (WHERE has_proof)::int AS proof_count,
              COUNT(amount) FILTER (WHERE pending)::int AS pending_count,
              COUNT(*) FILTER (WHERE amount IS NULL)::int AS without_amount
       FROM ${COUNTED} ${periodWhere}`,
      periodParams,
    ),
    pool.query(
      `SELECT COUNT(*)::int AS review_count
       FROM expenses
       WHERE user_id = $1 AND status <> 'LOGGED'`,
      [userId],
    ),
    // Every category, plus one row without an id for what has no category
    pool.query(
      `SELECT c.id, c.name, c.color, b.limit_amount::numeric(12,2)::text AS limit_amount,
              COALESCE(t.total, '0.00') AS total, COALESCE(t.pending, '0.00') AS pending
       FROM (SELECT id, name, color FROM categories WHERE user_id = $1
             UNION ALL SELECT NULL, 'Uncategorized', NULL) c
       LEFT JOIN budgets b ON b.category_id = c.id AND b.user_id = $1 AND b.month = $3::date
       LEFT JOIN (
         SELECT category_id, ${TOTAL}, ${PENDING}
         FROM ${COUNTED} WHERE day BETWEEN $3::date AND $4::date GROUP BY category_id
       ) t ON t.category_id IS NOT DISTINCT FROM c.id
       ORDER BY c.id IS NULL, c.name`,
      [...base, monthStart, monthEnd],
    ),
    pool.query(
      `SELECT counted.id, amount::numeric(12,2)::text AS amount, merchant, pending, has_proof,
              to_char(day, 'YYYY-MM-DD') AS day, c.name AS category_name
       FROM ${COUNTED}
       LEFT JOIN categories c ON c.id = category_id AND c.user_id = $1
       WHERE amount IS NOT NULL
       ORDER BY day DESC, logged_at DESC LIMIT 3`,
      base,
    ),
  ]);

  const periodRow = periodRes.rows[0];
  const entryCount = periodRow.entry_count;
  const proofPercent =
    entryCount === 0 ? 0 : Math.round((periodRow.proof_count * 100) / entryCount);

  const categories = catRes.rows.map((row) => ({
    id: row.id,
    name: row.name,
    color: row.color || null,
    spent: row.total,
    pending: row.pending,
    limit: row.limit_amount || null,
  }));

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
    expenseDate: row.day,
    hasProof: Boolean(row.has_proof),
    needsReview: row.pending,
  }));

  return {
    period: normalizedPeriod,
    month: monthStr,
    spent: periodRow.total,
    budgetTotal: formatPaise(budgetTotalPaise),
    budgetRemaining: formatPaise(budgetTotalPaise - budgetedSpentPaise),
    proofPercent,
    entryCount,
    reviewCount: reviewRes.rows[0]?.review_count || 0,
    pending: {
      amount: periodRow.pending,
      count: periodRow.pending_count,
      withoutAmount: periodRow.without_amount,
    },
    categories,
    recentEntries,
  };
}

const byKey = (rows) => new Map(rows.map(({ key, total, pending }) => [key, { total, pending }]));

export async function getTrends(userId, { month } = {}) {
  const pool = getPool();
  const timezone = await getUserTimezone(pool, userId);
  const todayYmd = getTodayYmd(timezone);
  const { monthStr, year, monthNum, daysInMonth, monthStart, monthEnd } = resolveMonth(
    month,
    todayYmd,
  );

  const sixMonthKeys = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const dt = new Date(Date.UTC(year, monthNum - 1 - offset, 1));
    sixMonthKeys.push(`${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}`);
  }
  const sixMonthsStart = `${sixMonthKeys[0]}-01`;

  const [dailyRes, monthlyRes] = await Promise.all([
    pool.query(
      `SELECT to_char(day, 'YYYY-MM-DD') AS key, ${TOTAL}, ${PENDING}
       FROM ${COUNTED} WHERE day BETWEEN $3::date AND $4::date GROUP BY day`,
      [userId, timezone, monthStart, monthEnd],
    ),
    pool.query(
      `SELECT to_char(day, 'YYYY-MM') AS key, ${TOTAL}, ${PENDING}
       FROM ${COUNTED} WHERE day BETWEEN $3::date AND $4::date GROUP BY 1`,
      [userId, timezone, sixMonthsStart, monthEnd],
    ),
  ]);

  const dailyByDate = byKey(dailyRes.rows);
  const daily = Array.from({ length: daysInMonth }, (_, i) => {
    const date = `${monthStr}-${pad2(i + 1)}`;
    return { date, ...(dailyByDate.get(date) ?? NOTHING) };
  });
  const monthlyByKey = byKey(monthlyRes.rows);
  const monthly = sixMonthKeys.map((key) => ({
    month: key,
    ...(monthlyByKey.get(key) ?? NOTHING),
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

  const pool = getPool();
  const params = [userId, await getUserTimezone(pool, userId)];
  const conditions = ['amount IS NOT NULL'];
  if (fromDate) conditions.push(`day >= $${params.push(fromDate)}::date`);
  if (toDate) conditions.push(`day <= $${params.push(toDate)}::date`);
  const where = conditions.join(' AND ');

  const [dowRes, todRes] = await Promise.all([
    pool.query(
      `SELECT EXTRACT(ISODOW FROM day)::int AS key, ${TOTAL}, ${PENDING}
       FROM ${COUNTED} WHERE ${where} GROUP BY 1`,
      params,
    ),
    pool.query(
      `SELECT CASE
                WHEN expense_time IS NULL THEN 'unknown'
                WHEN EXTRACT(HOUR FROM expense_time) BETWEEN 5 AND 11 THEN 'morning'
                WHEN EXTRACT(HOUR FROM expense_time) BETWEEN 12 AND 16 THEN 'afternoon'
                WHEN EXTRACT(HOUR FROM expense_time) BETWEEN 17 AND 20 THEN 'evening'
                ELSE 'night'
              END AS key, ${TOTAL}, ${PENDING}
       FROM ${COUNTED} WHERE ${where} GROUP BY 1`,
      params,
    ),
  ]);

  const byDay = byKey(dowRes.rows);
  const byTime = byKey(todRes.rows);
  const times = ['morning', 'afternoon', 'evening', 'night', 'unknown'];
  const pickTimes = (field) =>
    Object.fromEntries(times.map((time) => [time, (byTime.get(time) ?? NOTHING)[field]]));
  return {
    dayOfWeek: DAY_NAMES.map((day, i) => ({ day, ...(byDay.get(i + 1) ?? NOTHING) })),
    timeOfDay: pickTimes('total'),
    timeOfDayPending: pickTimes('pending'),
  };
}
