import { addDaysYmd, formatYmd } from '../rules/date.js';
import { normalizeMerchantKey } from '../rules/merchant.js';

// Synthetic shops only. [shop, category, lowest rupees, highest rupees, note]
const SHOPS = [
  ['Tiffin House', 'Food', 80, 600, 'lunch with the team'],
  ['Chai Point', 'Food', 20, 250, 'evening chai'],
  ['Idli Corner', 'Food', 40, 300, 'breakfast'],
  ['Green Basket Grocery', 'Food', 150, 3500, 'weekly vegetables'],
  ['Namma Metro', 'Transport', 20, 500, 'metro card top up'],
  ['Metro Auto', 'Transport', 40, 400, 'auto to office'],
  ['City Cabs', 'Transport', 120, 1500, 'airport drop'],
  ['Fabric Lane', 'Shopping', 400, 6000, 'cotton kurta'],
  ['Corner Electronics', 'Shopping', 300, 25000, 'phone charger'],
  ['Bright Power', 'Bills', 600, 5000, 'electricity bill'],
  ['Fastnet Broadband', 'Bills', 500, 1500, 'internet bill'],
  ['Metro Bookstore', 'Education', 150, 3000, 'exam guide'],
  ['Skillshed Classes', 'Education', 500, 9000, 'course fee'],
  ['Wellness Pharmacy', 'Other', 50, 2500, 'medicines'],
  ['Quick Repairs', null, 100, 4000, 'cycle repair'],
];

const BATCH = 1000;

/** Small deterministic generator so every run gives the same rows. */
function createRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

function buildRow(random, categoryIds, today) {
  const [merchant, category, low, high, note] = SHOPS[Math.floor(random() * SHOPS.length)];
  const rupees = low + Math.floor(random() * (high - low));
  const paise = random() < 0.2 ? '50' : '00';
  const daysAgo = Math.floor(random() * 730);
  const roll = random();
  const row = {
    category_id: categoryIds.get(category) ?? null,
    amount: `${rupees}.${paise}`,
    merchant,
    merchant_key: normalizeMerchantKey(merchant),
    note: random() < 0.6 ? note : null,
    raw_input: `${merchant} ${rupees}`,
    expense_date: addDaysYmd(today, -daysAgo),
    expense_time: random() < 0.5 ? `${String(8 + Math.floor(random() * 14)).padStart(2, '0')}:30` : null,
    days_ago: daysAgo,
    has_proof: random() < 0.6,
    status: 'LOGGED',
    review_reason: null,
  };
  if (roll < 0.02) {
    Object.assign(row, { status: 'DUPLICATE_FLAGGED', review_reason: 'NEAR_DUPLICATE' });
  } else if (roll < 0.04) {
    Object.assign(row, { status: 'NEEDS_REVIEW', review_reason: 'MISSING_AMOUNT', amount: null });
  } else if (roll < 0.05) {
    Object.assign(row, {
      status: 'NEEDS_REVIEW',
      review_reason: 'MISSING_DATE',
      expense_date: null,
    });
  }
  return row;
}

/** Add synthetic expenses to one account, replacing any added by an earlier run. */
export async function seedExpenses(pool, userId, { count = 5000, now = new Date() } = {}) {
  const today = formatYmd(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const random = createRandom(20261126);
  const categories = await pool.query('SELECT id, name FROM categories WHERE user_id = $1', [
    userId,
  ]);
  const categoryIds = new Map(categories.rows.map((c) => [c.name, c.id]));
  const rows = Array.from({ length: count }, () => buildRow(random, categoryIds, today));

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`DELETE FROM expenses WHERE user_id = $1 AND extraction->>'seed' = 'true'`, [
      userId,
    ]);
    for (let i = 0; i < rows.length; i += BATCH) {
      await client.query(
        `INSERT INTO expenses (
           user_id, category_id, amount, merchant, merchant_key, note, raw_input, expense_date,
           expense_time, logged_at, source, has_proof, proof_url, status, review_reason,
           review_reasons, extraction)
         SELECT $1, r.category_id, r.amount, r.merchant, r.merchant_key, r.note, r.raw_input,
           r.expense_date, r.expense_time, now() - make_interval(days => r.days_ago), 'text',
           r.has_proof, CASE WHEN r.has_proof THEN 'https://example.invalid/seed' END, r.status,
           r.review_reason,
           CASE WHEN r.review_reason IS NULL THEN '{}' ELSE ARRAY[r.review_reason] END,
           '{"seed": true}'::jsonb
         FROM jsonb_to_recordset($2::jsonb) AS r(
           category_id uuid, amount numeric, merchant text, merchant_key text, note text,
           raw_input text, expense_date date, expense_time time, days_ago int,
           has_proof boolean, status text, review_reason text)`,
        [userId, JSON.stringify(rows.slice(i, i + BATCH))],
      );
    }
    // A suspected duplicate always points at an earlier entry from the same shop
    await client.query(
      `UPDATE expenses d SET duplicate_of = (
         SELECT e.id FROM expenses e
         WHERE e.user_id = $1 AND e.status = 'LOGGED' AND e.merchant_key = d.merchant_key LIMIT 1)
       WHERE d.user_id = $1 AND d.status = 'DUPLICATE_FLAGGED' AND d.extraction->>'seed' = 'true'`,
      [userId],
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  await pool.query('ANALYZE expenses');
  return rows.length;
}
