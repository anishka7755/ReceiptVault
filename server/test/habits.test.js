import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { closePool, getPool } from '../src/db/pool.js';
import { createFakeProvider, makeFakeExtraction } from '../src/llm/fakeLlm.js';
import { createLlmClient } from '../src/llm/llmClient.js';
import { addDaysYmd, getTodayYmd } from '../src/rules/date.js';
import { findSuggestions, findUsualAmount } from '../src/rules/habits.js';

const row = (expense_date, amount = '20.00', merchant_key = 'chai') => ({
  expense_date,
  amount,
  merchant_key,
});
const newestFirst = (rows) =>
  [...rows].sort((a, b) => b.expense_date.localeCompare(a.expense_date));
const suggest = (rows, today) => findSuggestions(newestFirst(rows), today);

describe('C10 habit rules', () => {
  it('finds a usual amount from 3 of the last 5 rows only', () => {
    const amounts = (...list) => list.map((amount) => ({ amount }));
    expect(findUsualAmount(amounts('20.00', '25.00', '20.00', '30.00', '20.00'))).toBe('20.00');
    expect(findUsualAmount(amounts('20.00', '25.00', '20.00'))).toBeNull();
    expect(findUsualAmount(amounts('1.00', '2.00', '20.00', '3.00', '20.00', '20.00'))).toBeNull();
    expect(findUsualAmount([])).toBeNull();
  });

  it('suggests a frequent purchase from 3 different days in the previous 7', () => {
    const rows = [row('2026-11-25'), row('2026-11-23'), row('2026-11-19'), row('2026-11-19')];
    expect(suggest(rows, '2026-11-26')).toMatchObject([
      { key: 'chai', amount: '20.00', reason: 'Logged 4 times in the last 7 days' },
    ]);
  });

  it.each([
    ['only 2 different days', [row('2026-11-25'), row('2026-11-25'), row('2026-11-24')]],
    ['a day outside the week', [row('2026-11-25'), row('2026-11-24'), row('2026-11-18')]],
    ['different amounts', [row('2026-11-25'), row('2026-11-24'), row('2026-11-23', '25.00')]],
    [
      'already logged today',
      [row('2026-11-26', '99.00'), row('2026-11-25'), row('2026-11-24'), row('2026-11-23')],
    ],
  ])('does not suggest with %s', (_name, rows) => {
    expect(suggest(rows, '2026-11-26')).toEqual([]);
  });

  const rent = (...list) => list.map(([date, amount]) => row(date, amount, 'rent'));

  it('suggests a monthly payment with the latest amount', () => {
    const rows = rent(['2026-08-04', '11500.00'], ['2026-09-06', '12000.00'], ['2026-10-05', '12500.00']);
    expect(suggest(rows, '2026-11-03')).toMatchObject([
      { key: 'rent', amount: '12500.00', reason: 'Paid around the 5th for 3 months' },
    ]);
    expect(suggest(rows, '2026-11-08')).toHaveLength(1);
  });

  it('works across a new year', () => {
    const rows = rent(['2026-10-01', '500.00'], ['2026-11-01', '500.00'], ['2026-12-02', '500.00']);
    expect(suggest(rows, '2027-01-01')).toMatchObject([
      { reason: 'Paid around the 1st for 3 months' },
    ]);
  });

  it.each([
    ['too early', '2026-11-01', ['2026-08-05', '2026-09-05', '2026-10-05'], ['100', '100', '100']],
    ['too late', '2026-11-09', ['2026-08-05', '2026-09-05', '2026-10-05'], ['100', '100', '100']],
    ['a missing month', '2026-11-05', ['2026-07-05', '2026-09-05', '2026-10-05'], ['100', '100', '100']],
    ['amounts over 10% apart', '2026-11-05', ['2026-08-05', '2026-09-05', '2026-10-05'], ['100', '105', '111']],
    ['days over 3 apart', '2026-11-05', ['2026-08-03', '2026-09-05', '2026-10-07'], ['100', '100', '100']],
  ])('does not suggest a monthly payment when %s', (_name, today, dates, amounts) => {
    const rows = rent(...dates.map((date, i) => [date, `${amounts[i]}.00`]));
    expect(suggest(rows, today)).toEqual([]);
  });

  it('does not suggest a monthly payment already paid this month', () => {
    const rows = rent(
      ['2026-08-05', '100.00'],
      ['2026-09-05', '100.00'],
      ['2026-10-05', '100.00'],
      ['2026-11-02', '100.00'],
    );
    expect(suggest(rows, '2026-11-05')).toEqual([]);
  });

  it('returns at most 3, most frequent first', () => {
    const rows = ['a', 'b', 'c', 'd'].flatMap((key, i) =>
      Array.from({ length: 3 + i }, (_, day) => row(`2026-11-${25 - day}`, '20.00', key)),
    );
    expect(suggest(rows, '2026-11-26').map((s) => s.key)).toEqual(['d', 'c', 'b']);
  });
});

describe('C10 suggestions and habits API', () => {
  const suffix = Date.now();
  const today = getTodayYmd('Asia/Kolkata');
  let extraction = {};
  const provider = createFakeProvider({
    handler: () => JSON.stringify(makeFakeExtraction(extraction)),
  });
  const app = createApp({
    llmClient: createLlmClient({ primary: provider, fallback: provider, timeoutMs: 2000 }),
    disableRateLimit: true,
  });
  let user;
  let other;

  const call = (who, method, path, body) =>
    request(app)[method](`/api${path}`).set('Authorization', `Bearer ${who.token}`).send(body);

  async function register(name) {
    const res = await request(app).post('/api/auth/register').send({
      email: `c10-${name}-${suffix}@example.in`,
      password: 'strong-password-123',
    });
    const who = { id: res.body.user.id, token: res.body.accessToken };
    const cats = await call(who, 'get', '/categories');
    who.category = (wanted) => cats.body.categories.find((c) => c.name === wanted).id;
    return who;
  }

  async function addChai(who, daysAgo, changes = {}) {
    for (const days of daysAgo) {
      await getPool().query(
        `INSERT INTO expenses (user_id, merchant, merchant_key, amount, expense_date, logged_at,
           source, category_id, category_source)
         VALUES ($1, 'Chai Point', 'chai point', $2, $3, now() - make_interval(days => $4), 'text', $5, $6)`,
        [
          who.id,
          changes.amount ?? '20.00',
          addDaysYmd(today, -days),
          days,
          changes.categoryId ?? null,
          changes.categorySource ?? null,
        ],
      );
    }
  }

  const keys = async (who = user) =>
    (await call(who, 'get', '/suggestions')).body.items.map((item) => item.key);

  beforeAll(async () => {
    await runMigrations();
    user = await register('a');
    other = await register('b');
  });

  beforeEach(async () => {
    const ids = [[user.id, other.id]];
    await getPool().query('DELETE FROM expenses WHERE user_id = ANY($1::uuid[])', ids);
    await getPool().query('DELETE FROM habit_prefs WHERE user_id = ANY($1::uuid[])', ids);
    await getPool().query(
      'UPDATE users SET habits_enabled = true, suggestions_enabled = true WHERE id = ANY($1::uuid[])',
      ids,
    );
    extraction = {};
  });

  afterAll(async () => {
    await getPool().query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[user.id, other.id]]);
    await closePool();
  });

  it('requires sign-in', async () => {
    expect((await request(app).get('/api/suggestions')).status).toBe(401);
    expect((await request(app).get('/api/habits')).status).toBe(401);
  });

  it('lists a suggestion with its reason, never from another user', async () => {
    await addChai(user, [1, 2, 3], { categoryId: user.category('Food') });
    expect((await call(user, 'get', '/suggestions')).body).toEqual({
      enabled: true,
      items: [
        {
          key: 'chai point',
          merchant: 'Chai Point',
          amount: '20.00',
          category: 'Food',
          reason: 'Logged 3 times in the last 7 days',
        },
      ],
    });
    expect(await keys(other)).toEqual([]);
    expect((await call(other, 'post', '/suggestions/chai%20point/accept')).status).toBe(409);
    expect((await call(other, 'delete', '/habits/chai%20point')).status).toBe(404);
  });

  it('accepts once: yesterday is not a duplicate, a double tap never logs twice', async () => {
    await addChai(user, [1, 2, 3], { categoryId: user.category('Food') });
    const replies = await Promise.all([
      call(user, 'post', '/suggestions/chai%20point/accept'),
      call(user, 'post', '/suggestions/chai%20point/accept'),
    ]);
    expect(replies.map((r) => r.status).sort()).toEqual([200, 409]);
    const reply = replies.find((r) => r.status === 200).body;
    expect(reply).toMatchObject({
      kind: 'logged',
      actions: ['undo', 'edit'],
      expense: { source: 'suggestion', expenseDate: today, amount: '20.00', category: { name: 'Food' } },
    });
    expect(await keys()).toEqual([]);

    // Undo brings the suggestion back
    await call(user, 'delete', `/expenses/${reply.expense.id}`);
    expect(await keys()).toEqual(['chai point']);
  });

  it('flags a same-day match that is still waiting in Review', async () => {
    await addChai(user, [1, 2, 3]);
    await getPool().query(
      `INSERT INTO expenses (user_id, merchant, merchant_key, amount, expense_date, source, status)
       VALUES ($1, 'Chai Point', 'chai point', 20, $2, 'text', 'NEEDS_REVIEW')`,
      [user.id, today],
    );
    const res = await call(user, 'post', '/suggestions/chai%20point/accept');
    expect(res.body.kind).toBe('duplicate');
  });

  it('respects Not now, Stop suggesting and its undo', async () => {
    await addChai(user, [1, 2, 3]);
    await call(user, 'post', '/suggestions/chai%20point/dismiss', { mode: 'today' });
    expect(await keys()).toEqual([]);
    await getPool().query('UPDATE habit_prefs SET snoozed_until = $2 WHERE user_id = $1', [
      user.id,
      addDaysYmd(today, -1),
    ]);
    expect(await keys()).toEqual(['chai point']);

    const stop = await call(user, 'post', '/suggestions/chai%20point/dismiss', { mode: 'never' });
    expect(stop.status).toBe(204);
    expect(await keys()).toEqual([]);
    expect((await call(user, 'get', '/habits')).body.items).toMatchObject([{ neverSuggest: true }]);

    await call(user, 'patch', '/habits/chai%20point', { neverSuggest: false });
    expect(await keys()).toEqual(['chai point']);
    const bad = await call(user, 'post', '/suggestions/chai%20point/dismiss', { mode: 'later' });
    expect(bad.status).toBe(400);
  });

  it('forgets a shop without touching its expenses', async () => {
    await addChai(user, [1, 2, 3]);
    expect((await call(user, 'get', '/habits')).body.items).toEqual([
      {
        key: 'chai point',
        merchant: 'Chai Point',
        category: null,
        usualAmount: '20.00',
        neverSuggest: false,
      },
    ]);
    expect((await call(user, 'delete', '/habits/chai%20point')).status).toBe(204);
    expect(await keys()).toEqual([]);
    expect((await call(user, 'get', '/habits')).body.items).toEqual([]);
    expect((await call(user, 'get', '/expenses')).body.total).toBe(3);
  });

  it('pauses suggestions alone, or all habit help', async () => {
    const food = user.category('Food');
    await addChai(user, [1, 2, 3], { categoryId: food, categorySource: 'user' });
    extraction = { merchant: 'Chai Point', amount: null, category_suggestion: null };

    await call(user, 'patch', '/settings', { suggestionsEnabled: false });
    expect((await call(user, 'get', '/suggestions')).body).toEqual({ enabled: false, items: [] });
    const helped = await call(user, 'post', '/intake/text', { note: 'chai point today' });
    expect(helped.body.question.chips[0]).toEqual({ label: 'Usual: ₹20', value: '20.00' });
    expect(helped.body.expense).toMatchObject({ categorySource: 'habit', category: { id: food } });

    await call(user, 'patch', '/settings', { suggestionsEnabled: true, habitsEnabled: false });
    expect((await call(user, 'get', '/suggestions')).body.enabled).toBe(false);
    const plain = await call(user, 'post', '/intake/text', { note: 'chai point today' });
    expect(plain.body.question.chips).toHaveLength(1);
    expect(plain.body.expense.category).toBeNull();
  });

  it('never fills the usual amount silently, and a tap on it logs the entry', async () => {
    await addChai(user, [5, 6, 7]);
    extraction = { merchant: 'Chai Point', amount: null, category_suggestion: null };
    const asked = await call(user, 'post', '/intake/text', { note: 'chai point today' });
    expect(asked.body).toMatchObject({ kind: 'question', expense: { amount: null } });

    const review = await call(user, 'get', '/expenses/review');
    expect(review.body.items[0].suggestedAmount).toEqual({ value: '20.00', from: 'usual' });

    const answered = await call(user, 'post', `/expenses/${asked.body.expense.id}/answer`, {
      field: 'amount',
      value: '20.00',
    });
    expect(answered.body).toMatchObject({ kind: 'logged', expense: { amount: '20.00' } });
  });

  it('remembers only categories the user chose, and the model wins when it is valid', async () => {
    const [food, bills] = [user.category('Food'), user.category('Bills')];
    await addChai(user, [9], { categoryId: bills, categorySource: 'model' });
    extraction = { merchant: 'Chai Point', amount: 35, category_suggestion: 'Snacks' };
    const first = await call(user, 'post', '/intake/text', { note: 'chai point 35 today' });
    expect(first.body.expense.category).toBeNull();

    await call(user, 'patch', `/expenses/${first.body.expense.id}`, { categoryId: food });
    extraction.amount = 45;
    const second = await call(user, 'post', '/intake/text', { note: 'chai point 45 today' });
    expect(second.body.expense).toMatchObject({ categorySource: 'habit', category: { name: 'Food' } });

    extraction = { ...extraction, amount: 55, category_suggestion: 'Bills' };
    const third = await call(user, 'post', '/intake/text', { note: 'chai point 55 today' });
    expect(third.body.expense).toMatchObject({ categorySource: 'model', category: { name: 'Bills' } });
  });
});
