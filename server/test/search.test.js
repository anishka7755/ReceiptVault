import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { closePool, getPool } from '../src/db/pool.js';
import { seedExpenses } from '../src/db/seedExpenses.js';
import { addDaysYmd, getTodayYmd } from '../src/rules/date.js';

const app = createApp({ disableRateLimit: true });
const suffix = Date.now();
const today = getTodayYmd('Asia/Kolkata');

async function register(name) {
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      email: `c08-${name}-${suffix}@example.in`,
      password: 'strong-password-123',
      displayName: name,
    });
  return { id: res.body.user.id, token: res.body.accessToken };
}

const get = (user, query) =>
  request(app).get('/api/expenses').query(query).set('Authorization', `Bearer ${user.token}`);

async function names(user, query) {
  const res = await get(user, query);
  expect(res.status).toBe(200);
  return res.body.items.map((item) => item.merchant);
}

describe('C08 GET /api/expenses', () => {
  let userA;
  let userB;
  let foodId;

  beforeAll(async () => {
    await runMigrations();
    userA = await register('a');
    userB = await register('b');
    const pool = getPool();
    const cats = await pool.query('SELECT id, name FROM categories WHERE user_id = $1', [userA.id]);
    const category = (name) => cats.rows.find((c) => c.name === name).id;
    foodId = category('Food');

    const rows = [
      // merchant, category, amount, date, proof, status, note, raw
      ['Tiffin House', foodId, '450.00', '2025-11-26', true, 'LOGGED', 'team lunch', 'tiffin 450'],
      ['Metro Bookstore', category('Education'), '1250.00', '2025-11-20', false, 'LOGGED', null, 'books 1,250'],
      ['Corner Stall', null, '90.00', addDaysYmd(today, -1), false, 'LOGGED', 'food for the road', 'stall 90'],
      ['100% Juice_Bar', foodId, '300.00', '2025-10-02', true, 'LOGGED', "o'brien treat", 'juice'],
      ['Pending Cafe', foodId, null, today, false, 'NEEDS_REVIEW', null, 'pending cafe'],
      ['Twice Mart', null, '700.00', '2025-10-03', true, 'DUPLICATE_FLAGGED', null, 'twice 700'],
      ['No Date Shop', null, '100.00', null, false, 'NEEDS_REVIEW', null, 'no date 100'],
    ];
    for (const [merchant, cat, amount, date, proof, status, note, raw] of rows) {
      await pool.query(
        `INSERT INTO expenses (user_id, merchant, category_id, amount, expense_date, has_proof,
           proof_url, status, note, raw_input, source)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'text')`,
        [userA.id, merchant, cat, amount, date, proof, proof ? 'https://example.invalid/p' : null, status, note, raw],
      );
    }
    await pool.query(
      `UPDATE expenses SET duplicate_of = (SELECT id FROM expenses WHERE user_id = $1 AND merchant = 'Tiffin House')
       WHERE user_id = $1 AND status = 'DUPLICATE_FLAGGED'`,
      [userA.id],
    );
    await pool.query(
      `INSERT INTO expenses (user_id, merchant, amount, expense_date, source)
       VALUES ($1, 'Tiffin Secret', 450, '2025-11-26', 'text')`,
      [userB.id],
    );
  });

  afterAll(async () => {
    await getPool().query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[userA.id, userB.id]]);
    await closePool();
  });

  it('requires sign-in', async () => {
    expect((await request(app).get('/api/expenses')).status).toBe(401);
  });

  it('lists everything newest first with totals, undated entries on top', async () => {
    const res = await get(userA, {});
    expect(res.body).toMatchObject({
      total: 7,
      page: 1,
      pageSize: 20,
      amountTotal: '2190.00', // 450 + 1250 + 90 + 300, and 100 in Review
      pendingTotal: '100.00',
      interpreted: [],
      closeMatches: [],
    });
    expect(res.body.items.map((i) => i.merchant)).toEqual([
      'No Date Shop',
      'Pending Cafe',
      'Corner Stall',
      'Tiffin House',
      'Metro Bookstore',
      'Twice Mart',
      '100% Juice_Bar',
    ]);
    expect(res.body.items[3]).not.toHaveProperty('proof_url');
    expect(res.body.items[3]).toMatchObject({ amount: '450.00', category: { name: 'Food' } });
  });

  it.each([
    ['tiffin', ['Tiffin House']],
    ['TIFF hou', ['Tiffin House']],
    ['team lunch', ['Tiffin House']],
    ['educ', ['Metro Bookstore']],
    ['food', ['Pending Cafe', 'Corner Stall', 'Tiffin House', '100% Juice_Bar']],
    ['450', ['Tiffin House']],
    ['1,250', ['Metro Bookstore']],
    ['over 500', ['Metro Bookstore', 'Twice Mart']],
    ['under 100', ['Corner Stall']],
    ['90-300', ['No Date Shop', 'Corner Stall', '100% Juice_Bar']],
    ['yesterday', ['Corner Stall']],
    ['nov 2025', ['Tiffin House', 'Metro Bookstore']],
    ['26/11/2025', ['Tiffin House']],
    ['with receipt', ['Tiffin House', 'Twice Mart', '100% Juice_Bar']],
    ['review', ['No Date Shop', 'Pending Cafe']],
    ['duplicate', ['Twice Mart']],
    ['food with receipt under 400', ['100% Juice_Bar']],
    ['nov 2025 over 1000 no receipt', ['Metro Bookstore']],
    ['100%', ['100% Juice_Bar']],
    ['juice_', ['100% Juice_Bar']],
    ["o'brien", ['100% Juice_Bar']],
    ['"tiffin house"', ['Tiffin House']],
    ['"house tiffin"', []],
  ])('finds the right entries for %s', async (q, expected) => {
    expect(await names(userA, { q })).toEqual(expected);
  });

  it('treats wildcards, quotes and SQL as plain characters', async () => {
    for (const q of ['%%', '__', '\\', "'; DROP TABLE expenses; --", 'x\u0000y']) {
      expect(await names(userA, { q })).toEqual([]);
    }
  });

  it('returns what it understood as chips', async () => {
    const res = await get(userA, { q: 'Food over 200 "team"' });
    expect(res.body.interpreted).toEqual([
      { kind: 'category', label: 'Food', text: 'Food' },
      { kind: 'amount', label: 'Over ₹200', text: 'over 200' },
    ]);
  });

  it('lets filter controls override typed words of the same kind', async () => {
    const res = await get(userA, { q: 'food nov 2025', from: '2025-10-01', to: '2025-10-31' });
    expect(res.body.items.map((i) => i.merchant)).toEqual(['100% Juice_Bar']);
    expect(res.body.interpreted.map((i) => i.kind)).toEqual(['category']);
    expect(await names(userA, { q: 'food', categoryId: 'none', status: 'LOGGED' })).toEqual([
      'Corner Stall',
    ]);
    expect(await names(userA, { categoryId: foodId, proof: 'yes', min: '400', max: '450' })).toEqual(
      ['Tiffin House'],
    );
  });

  it('sorts by whitelisted columns and pages without repeats', async () => {
    expect((await names(userA, { sort: 'amount', order: 'desc' }))[0]).toBe('Metro Bookstore');
    expect((await names(userA, { sort: 'amount', order: 'asc' }))[0]).toBe('Corner Stall');
    expect((await names(userA, { sort: 'date', order: 'asc' }))[0]).toBe('100% Juice_Bar');

    const seen = [];
    for (const page of [1, 2, 3, 4]) seen.push(...(await names(userA, { page, pageSize: 2 })));
    expect(seen).toHaveLength(7);
    expect(new Set(seen).size).toBe(7);
    const past = await get(userA, { page: 9, pageSize: 2 });
    expect(past.body).toMatchObject({ items: [], total: 7, page: 9 });
  });

  it.each([
    { sort: 'amount; DROP TABLE users' },
    { order: 'sideways' },
    { pageSize: 101 },
    { page: 0 },
    { from: '2026-02-31' },
    { categoryId: 'food' },
    { min: 'abc' },
    { q: 'x'.repeat(201) },
  ])('rejects %j', async (query) => {
    const res = await get(userA, query);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION');
  });

  it('never returns another user’s rows, also in close matches', async () => {
    expect(await names(userB, { q: 'tiffin' })).toEqual(['Tiffin Secret']);
    expect(await names(userB, { categoryId: foodId })).toEqual([]);
    const close = await get(userA, { q: 'tifin secrt' });
    expect(close.body.closeMatches.map((i) => i.merchant)).not.toContain('Tiffin Secret');
  });

  it('offers close matches for a spelling slip only when nothing matched', async () => {
    const slip = await get(userA, { q: 'tifin' });
    expect(slip.body.total).toBe(0);
    expect(slip.body.closeMatches.map((i) => i.merchant)).toEqual(['Tiffin House']);
    expect((await get(userA, { q: 'tiffin' })).body.closeMatches).toEqual([]);
    expect((await get(userA, { q: 'tifin over 1000' })).body.closeMatches).toEqual([]);
    expect((await get(userA, { q: 'zzzzqqq' })).body.closeMatches).toEqual([]);
    expect((await get(userA, { q: '99999' })).body.closeMatches).toEqual([]);
  });

  it('searches 5,000 entries and reports p95 of 50 mixed searches', { timeout: 120000 }, async () => {
    const user = await register('perf');
    const server = app.listen(0);
    try {
      expect(await seedExpenses(getPool(), user.id, { count: 5000 })).toBe(5000);
      const queries = [
        '', 'chai', 'food', '450', 'over 500', 'tiffin last month', 'metro with receipt',
        'bookstore nov 2025', 'electricity bill', 'tifin', 'review', '100-300 transport',
        'cotton no receipt', 'zzqqxx', 'last week', 'duplicate', '"course fee"', 'a',
      ];
      // A bare query shows how much of each time is only the trip to the database
      const trips = [];
      for (let i = 0; i < 20; i += 1) {
        const started = performance.now();
        await getPool().query('SELECT 1');
        trips.push(performance.now() - started);
      }
      trips.sort((a, b) => a - b);
      const base = `http://127.0.0.1:${server.address().port}/api/expenses`;
      const times = [];
      for (let i = 0; i < 50; i += 1) {
        const params = new URLSearchParams({
          q: queries[i % queries.length],
          sort: i % 3 === 0 ? 'amount' : 'date',
          page: String(1 + (i % 4)),
        });
        const started = performance.now();
        const res = await fetch(`${base}?${params}`, {
          headers: { Authorization: `Bearer ${user.token}` },
        });
        await res.json();
        times.push(performance.now() - started);
        expect(res.status).toBe(200);
      }
      times.sort((a, b) => a - b);
      const at = (p) => Math.round(times[Math.ceil(p * times.length) - 1]);
      console.log(`Search over 5,000 rows, 50 requests: p50 ${at(0.5)}ms, p95 ${at(0.95)}ms, max ${at(1)}ms. One empty database trip: p50 ${Math.round(trips[9])}ms, p95 ${Math.round(trips[18])}ms`);
    } finally {
      server.close();
      await getPool().query('DELETE FROM users WHERE id = $1', [user.id]);
    }
  });
});
