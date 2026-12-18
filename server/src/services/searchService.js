import { z } from 'zod';
import { getPool } from '../db/pool.js';
import { getTodayYmd } from '../rules/date.js';
import { parseSearchQuery } from '../rules/searchQuery.js';
import {
  COUNTS_TOWARDS_TOTALS,
  EXPENSE_SELECT_COLS,
  IS_PENDING,
  formatExpense,
} from './expenseModel.js';

const CLOSE_MATCH_LIMIT = 5;
const CLOSE_MATCH_THRESHOLD = 0.4;

// Whitelist: user input only ever picks a key, never SQL.
// Newest first keeps entries with no date yet on top, so they are not lost on the last page.
const ORDER_BY = {
  date: {
    desc: 'e.expense_date DESC NULLS FIRST, e.logged_at DESC, e.id',
    asc: 'e.expense_date ASC NULLS LAST, e.logged_at ASC, e.id',
  },
  amount: {
    desc: 'e.amount DESC NULLS LAST, e.logged_at DESC, e.id',
    asc: 'e.amount ASC NULLS LAST, e.logged_at DESC, e.id',
  },
  logged: { desc: 'e.logged_at DESC, e.id', asc: 'e.logged_at ASC, e.id' },
};

const emptyToUndefined = (value) => (value === '' ? undefined : value);
const optional = (schema) => z.preprocess(emptyToUndefined, schema.optional());
const dateParam = optional(z.iso.date('Use a date like 2026-11-26.'));
const amountParam = optional(
  z.string().regex(/^\d{1,10}(\.\d{1,2})?$/, 'Use an amount like 450 or 450.50.'),
);

export const searchQuerySchema = z.object({
  q: optional(
    z
      .string()
      .max(200, 'Search is limited to 200 characters.')
      .transform((value) => value.replaceAll('\u0000', '')),
  ),
  from: dateParam,
  to: dateParam,
  categoryId: optional(z.union([z.literal('none'), z.uuid()], 'Choose a category from the list.')),
  status: optional(z.enum(['all', 'LOGGED', 'NEEDS_REVIEW', 'DUPLICATE_FLAGGED'])),
  proof: optional(z.enum(['yes', 'no'])),
  min: amountParam,
  max: amountParam,
  sort: z.preprocess(emptyToUndefined, z.enum(['date', 'amount', 'logged']).default('date')),
  order: z.preprocess(emptyToUndefined, z.enum(['asc', 'desc']).default('desc')),
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(100000).default(1)),
  pageSize: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(100).default(20)),
});

const likePattern = (text) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

/** Collects conditions with numbered parameters. Every list starts with user_id. */
function createWhere(userId) {
  const params = [userId];
  const conditions = ['e.user_id = $1'];
  const bind = (value) => `$${params.push(value)}`;
  return { params, conditions, bind, sql: () => conditions.join(' AND ') };
}

/** Text in shop, note or typed input, or in the category name. */
function textCondition(where, word, categories) {
  const matches = [`e.search_text ILIKE ${where.bind(likePattern(word))}`];
  const needle = word.toLowerCase();
  const ids = categories.filter((c) => c.name.toLowerCase().includes(needle)).map((c) => c.id);
  if (ids.length > 0) matches.push(`e.category_id = ANY(${where.bind(ids)}::uuid[])`);
  return `(${matches.join(' OR ')})`;
}

function amountCondition({ bind }, item) {
  if (item.op === 'gt') return `e.amount > ${bind(item.value)}::numeric`;
  if (item.op === 'lt') return `e.amount < ${bind(item.value)}::numeric`;
  if (item.op === 'between') {
    return `e.amount BETWEEN ${bind(item.min)}::numeric AND ${bind(item.max)}::numeric`;
  }
  const exact = `e.amount = ${bind(item.value)}::numeric`;
  const inText = item.digits.map((d) => `e.search_text ILIKE ${bind(likePattern(d))}`);
  return `(${[exact, ...inText].join(' OR ')})`;
}

function itemCondition(where, item, categories) {
  const { bind } = where;
  switch (item.kind) {
    case 'text':
      return textCondition(where, item.value, categories);
    case 'category':
      return textCondition(where, item.word, categories);
    case 'date':
      return `e.expense_date BETWEEN ${bind(item.from)}::date AND ${bind(item.to)}::date`;
    case 'proof':
      return `e.has_proof = ${bind(item.value)}`;
    case 'status':
      return `e.status = ${bind(item.value)}`;
    case 'amount':
      return amountCondition(where, item);
    default:
      throw new Error(`Unknown search item: ${item.kind}`);
  }
}

/** A filter control overrides typed words of the same kind. */
function overriddenKinds(filters) {
  const kinds = new Set();
  if (filters.from || filters.to) kinds.add('date');
  if (filters.categoryId) kinds.add('category');
  if (filters.status && filters.status !== 'all') kinds.add('status');
  if (filters.proof) kinds.add('proof');
  if (filters.min || filters.max) kinds.add('amount');
  return kinds;
}

function addFilterConditions({ conditions, bind }, filters) {
  if (filters.from) conditions.push(`e.expense_date >= ${bind(filters.from)}::date`);
  if (filters.to) conditions.push(`e.expense_date <= ${bind(filters.to)}::date`);
  if (filters.categoryId === 'none') conditions.push('e.category_id IS NULL');
  else if (filters.categoryId) conditions.push(`e.category_id = ${bind(filters.categoryId)}::uuid`);
  if (filters.status && filters.status !== 'all') {
    conditions.push(`e.status = ${bind(filters.status)}`);
  }
  if (filters.proof) conditions.push(`e.has_proof = ${bind(filters.proof === 'yes')}`);
  if (filters.min) conditions.push(`e.amount >= ${bind(filters.min)}::numeric`);
  if (filters.max) conditions.push(`e.amount <= ${bind(filters.max)}::numeric`);
}

async function loadSearchContext(pool, userId) {
  const [userRes, categoriesRes] = await Promise.all([
    pool.query('SELECT timezone FROM users WHERE id = $1', [userId]),
    pool.query('SELECT id, name FROM categories WHERE user_id = $1', [userId]),
  ]);
  return { today: getTodayYmd(userRes.rows[0]?.timezone), categories: categoriesRes.rows };
}

const FROM_EXPENSES = `FROM expenses e
  LEFT JOIN categories c ON c.id = e.category_id AND c.user_id = e.user_id`;

/** Used only when nothing matched: the same filters, but plain words may be misspelled. */
async function findCloseMatches(pool, userId, filters, items, categories) {
  const isLoose = (item) => item.kind === 'text' && !item.quoted;
  const words = items.filter(isLoose);
  if (words.length === 0) return [];

  const where = createWhere(userId);
  addFilterConditions(where, filters);
  for (const item of items.filter((i) => !isLoose(i))) {
    where.conditions.push(itemCondition(where, item, categories));
  }
  const scores = words.map((item) => {
    const word = `${where.bind(item.value.toLowerCase())}::text`;
    return `greatest(word_similarity(${word}, e.search_text),
      word_similarity(${word}, lower(coalesce(c.name, ''))))`;
  });
  for (const score of scores) where.conditions.push(`${score} >= ${CLOSE_MATCH_THRESHOLD}`);

  const res = await pool.query(
    `SELECT ${EXPENSE_SELECT_COLS}
     ${FROM_EXPENSES}
     WHERE ${where.sql()}
     ORDER BY ${scores.join(' + ')} DESC, ${ORDER_BY.date.desc}
     LIMIT ${CLOSE_MATCH_LIMIT}`,
    where.params,
  );
  return res.rows.map(formatExpense);
}

async function prepareSearch(pool, userId, { q = '', ...filters }) {
  const { today, categories } = await loadSearchContext(pool, userId);

  const overridden = overriddenKinds(filters);
  const items = parseSearchQuery(q, { today, categories }).filter(
    (item) => !overridden.has(item.kind),
  );

  const where = createWhere(userId);
  addFilterConditions(where, filters);
  for (const item of items) where.conditions.push(itemCondition(where, item, categories));
  return { where, filters, items, categories };
}

/** Every row of the current search and filters, in the same order, without paging. */
export async function exportExpenses(userId, params) {
  const { sort, order } = params;
  const pool = getPool();
  const { where } = await prepareSearch(pool, userId, params);
  const res = await pool.query(
    `SELECT ${EXPENSE_SELECT_COLS}
     ${FROM_EXPENSES}
     WHERE ${where.sql()}
     ORDER BY ${ORDER_BY[sort][order]}`,
    where.params,
  );
  return res.rows.map(formatExpense);
}

export async function searchExpenses(userId, params) {
  const { sort, order, page, pageSize } = params;
  const pool = getPool();
  const { where, filters, items, categories } = await prepareSearch(pool, userId, params);
  const whereSql = where.sql();
  const limitParam = `$${where.params.length + 1}`;
  const offsetParam = `$${where.params.length + 2}`;

  const [totals, rows] = await Promise.all([
    pool.query(
      `SELECT count(*)::int AS total,
              coalesce(sum(e.amount) FILTER (WHERE ${COUNTS_TOWARDS_TOTALS}), 0)::numeric(20,2)
                AS amount_total,
              coalesce(sum(e.amount) FILTER (WHERE ${COUNTS_TOWARDS_TOTALS} AND ${IS_PENDING}), 0)::numeric(20,2)
                AS pending_total
       FROM expenses e
       WHERE ${whereSql}`,
      where.params,
    ),
    pool.query(
      `SELECT ${EXPENSE_SELECT_COLS}
       ${FROM_EXPENSES}
       WHERE ${whereSql}
       ORDER BY ${ORDER_BY[sort][order]}
       LIMIT ${limitParam} OFFSET ${offsetParam}`,
      [...where.params, pageSize, (page - 1) * pageSize],
    ),
  ]);

  const { total, amount_total: amountTotal, pending_total: pendingTotal } = totals.rows[0];
  return {
    items: rows.rows.map(formatExpense),
    total,
    page,
    pageSize,
    amountTotal,
    pendingTotal,
    interpreted: items
      .filter((item) => item.kind !== 'text')
      .map(({ kind, label, text }) => ({ kind, label, text })),
    closeMatches:
      total === 0 ? await findCloseMatches(pool, userId, filters, items, categories) : [],
  };
}
