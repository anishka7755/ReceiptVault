// Simple thresholds over the user's own logged rows (SMART_FEATURES.md). No model, no training.
import { addDaysYmd } from './date.js';

const USUAL_WINDOW = 5;
const USUAL_MIN = 3;
const FREQUENT_DAYS = 7;
const FREQUENT_MIN_DAYS = 3;
const MONTHS_NEEDED = 3;
const DAY_TOLERANCE = 3;

const toPaise = (amount) => BigInt(String(amount).replace('.', ''));
const dayOf = (row) => Number(row.expense_date.slice(8, 10));

export function groupBy(rows, keyOf) {
  const groups = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
}

/** The amount seen at least 3 times in the last 5 rows (newest first), or null. */
export function findUsualAmount(rows) {
  const recent = rows.slice(0, USUAL_WINDOW);
  for (const [amount, same] of groupBy(recent, (row) => row.amount)) {
    if (same.length >= USUAL_MIN) return amount;
  }
  return null;
}

/** Same amount on 3 or more different days in the 7 days before today. */
function findFrequent(rows, today) {
  const since = addDaysYmd(today, -FREQUENT_DAYS);
  const recent = rows.filter((row) => row.expense_date >= since && row.expense_date < today);
  let best = null;
  for (const [amount, same] of groupBy(recent, (row) => row.amount)) {
    const days = new Set(same.map((row) => row.expense_date)).size;
    if (days >= FREQUENT_MIN_DAYS && (!best || same.length > best.times)) {
      best = { amount, times: same.length };
    }
  }
  return best && { ...best, reason: `Logged ${best.times} times in the last 7 days` };
}

function ordinal(n) {
  const isTeen = n >= 11 && n <= 13;
  return `${n}${isTeen ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th')}`;
}

function previousMonths(today) {
  const index = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
  return Array.from({ length: MONTHS_NEEDED }, (_, i) => {
    const month = index - 1 - i;
    return `${Math.floor(month / 12)}-${String((month % 12) + 1).padStart(2, '0')}`;
  });
}

/** Amounts within 10% of each other and days of the month within 3 days of each other. */
function arePaired(a, b) {
  const [low, high] = [toPaise(a.amount), toPaise(b.amount)].sort((x, y) => (x < y ? -1 : 1));
  return high * 100n <= low * 110n && Math.abs(dayOf(a) - dayOf(b)) <= DAY_TOLERANCE;
}

/** One similar payment in each of the last 3 months, due around today, none yet this month. */
function findMonthly(rows, today) {
  if (rows.some((row) => row.expense_date.startsWith(today.slice(0, 7)))) return null;

  const [newest, middle, oldest] = previousMonths(today).map((month) =>
    rows.filter((row) => row.expense_date.startsWith(month)),
  );
  for (const a of newest) {
    for (const b of middle.filter((row) => arePaired(a, row))) {
      for (const c of oldest.filter((row) => arePaired(a, row) && arePaired(b, row))) {
        const median = [dayOf(a), dayOf(b), dayOf(c)].sort((x, y) => x - y)[1];
        if (Math.abs(Number(today.slice(8, 10)) - median) <= DAY_TOLERANCE) {
          return { amount: a.amount, reason: `Paid around the ${ordinal(median)} for 3 months` };
        }
      }
    }
  }
  return null;
}

/**
 * Up to 3 suggestions. `rows` are logged rows, newest first, already without forgotten,
 * snoozed and stopped shops.
 */
export function findSuggestions(rows, today, limit = 3) {
  const frequent = [];
  const monthly = [];
  for (const [key, own] of groupBy(rows, (row) => row.merchant_key)) {
    if (own.some((row) => row.expense_date === today)) continue;
    const often = findFrequent(own, today);
    const match = often ?? findMonthly(own, today);
    if (match) (often ? frequent : monthly).push({ key, latest: own[0], ...match });
  }
  frequent.sort((a, b) => b.times - a.times);
  return [...frequent, ...monthly].slice(0, limit);
}
