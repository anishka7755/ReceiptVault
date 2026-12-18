import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { closePool, getPool } from '../src/db/pool.js';

describe('C07 analytics endpoints', () => {
  const app = createApp();
  const suffix = Date.now();
  const emailA = `c07-ana-a-${suffix}@example.in`;
  const emailB = `c07-ana-b-${suffix}@example.in`;
  const password = 'strong-password-123';

  let tokenA = '';
  let tokenB = '';
  let userAId = '';
  let userBId = '';
  let foodId = '';
  let shoppingId = '';

  beforeAll(async () => {
    const pool = getPool();
    await runMigrations(pool);

    const regA = await request(app).post('/api/auth/register').send({
      email: emailA,
      password,
      displayName: 'Analytics A',
    });
    tokenA = regA.body.accessToken;
    userAId = regA.body.user.id;

    const regB = await request(app).post('/api/auth/register').send({
      email: emailB,
      password,
      displayName: 'Analytics B',
    });
    tokenB = regB.body.accessToken;
    userBId = regB.body.user.id;

    const catsRes = await request(app)
      .get('/api/categories')
      .set('Authorization', `Bearer ${tokenA}`);
    const cats = catsRes.body.categories;
    foodId = cats.find((c) => c.name === 'Food').id;
    shoppingId = cats.find((c) => c.name === 'Shopping').id;

    // Set budgets for 2026-11: Food 1000.00, Shopping 500.00 (total 1500.00)
    await request(app)
      .put('/api/budgets')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ categoryId: foodId, month: '2026-11', limit: '1000.00' });
    await request(app)
      .put('/api/budgets')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ categoryId: shoppingId, month: '2026-11', limit: '500.00' });

    // Insert fixture expenses for User A in 2026-11 (plus 1 in 2026-09) and User B
    // 2026-11-02 is Monday, 2026-11-06 is Friday, 2026-11-07 is Saturday
    await pool.query(
      `INSERT INTO expenses (
        user_id, category_id, amount, merchant, expense_date, expense_time, source, has_proof, proof_url, status
      ) VALUES
        ($1, $2, 400.00, 'Tiffin House', '2026-11-02', '09:15:00', 'text', true, 'https://example.invalid/p1', 'LOGGED'),
        ($1, $3, 700.00, 'City Mart', '2026-11-06', '14:30:00', 'text', false, null, 'LOGGED'),
        ($1, null, 250.00, 'Corner Stall', '2026-11-07', '19:45:00', 'text', true, 'https://example.invalid/p2', 'LOGGED'),
        ($1, $2, 150.00, 'Late Chai', '2026-11-07', null, 'text', false, null, 'LOGGED'),
        ($1, $2, 999.00, 'Pending Cafe', '2026-11-08', '10:00:00', 'text', false, null, 'NEEDS_REVIEW'),
        ($1, $2, 888.00, 'Dup Cafe', '2026-11-08', '10:00:00', 'text', false, null, 'DUPLICATE_FLAGGED'),
        ($1, $2, 300.00, 'Old Sept Meal', '2026-09-15', '22:15:00', 'text', false, null, 'LOGGED'),
        ($4, null, 5000.00, 'Other User Spend', '2026-11-05', '12:00:00', 'text', true, 'https://example.invalid/p3', 'LOGGED')`,
      [userAId, foodId, shoppingId, userBId],
    );
    await pool.query(
      `UPDATE expenses SET duplicate_of = (SELECT id FROM expenses WHERE user_id = $1 AND merchant = 'Pending Cafe')
       WHERE user_id = $1 AND merchant = 'Dup Cafe'`,
      [userAId],
    );
  });

  afterAll(async () => {
    await getPool().query(`DELETE FROM users WHERE email LIKE 'c07-ana-%'`);
    await closePool();
  });

  it('requires authentication on all analytics routes', async () => {
    const r1 = await request(app).get('/api/analytics/summary');
    const r2 = await request(app).get('/api/analytics/trends');
    const r3 = await request(app).get('/api/analytics/patterns');
    expect(r1.status).toBe(401);
    expect(r2.status).toBe(401);
    expect(r3.status).toBe(401);
  });

  it('returns zeroed summary for an empty month including Uncategorized', async () => {
    const res = await request(app)
      .get('/api/analytics/summary?period=this_month&month=2025-01')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    expect(res.body.spent).toBe('0.00');
    expect(res.body.budgetTotal).toBe('0.00');
    expect(res.body.budgetRemaining).toBe('0.00');
    expect(res.body.proofPercent).toBe(0);
    expect(res.body.entryCount).toBe(0);
    expect(res.body.reviewCount).toBe(2);

    const uncat = res.body.categories.find((c) => c.name === 'Uncategorized');
    expect(uncat).toEqual({
      id: null,
      name: 'Uncategorized',
      color: null,
      spent: '0.00',
      pending: '0.00',
      limit: null,
    });
  });

  it('computes accurate summary, budgetRemaining, Uncategorized, and period switching', async () => {
    const monthRes = await request(app)
      .get('/api/analytics/summary?period=this_month&month=2026-11')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(monthRes.status).toBe(200);
    // 400 + 700 + 250 + 150 + 999 in Review (not Sept, not User B)
    expect(monthRes.body.spent).toBe('2499.00');
    expect(monthRes.body.entryCount).toBe(5);
    expect(monthRes.body.proofPercent).toBe(40);
    expect(monthRes.body.pending).toEqual({ amount: '999.00', count: 1, withoutAmount: 0 });
    expect(monthRes.body.reviewCount).toBe(2);
    // Food (550 + 999 in Review) + Shopping 700 = 2249 spent vs 1500 in limits
    expect(monthRes.body.budgetTotal).toBe('1500.00');
    expect(monthRes.body.budgetRemaining).toBe('-749.00');

    const food = monthRes.body.categories.find((c) => c.name === 'Food');
    const shopping = monthRes.body.categories.find((c) => c.name === 'Shopping');
    const uncat = monthRes.body.categories.find((c) => c.name === 'Uncategorized');
    expect(food).toMatchObject({ spent: '1549.00', pending: '999.00' });
    expect(shopping.pending).toBe('0.00');
    expect(food.limit).toBe('1000.00');
    expect(shopping.spent).toBe('700.00');
    expect(shopping.limit).toBe('500.00');
    expect(uncat.spent).toBe('250.00');
    expect(uncat.limit).toBeNull();

    // Recent entries: 3 latest LOGGED
    expect(monthRes.body.recentEntries).toHaveLength(3);
    expect(monthRes.body.recentEntries[0]).toMatchObject({
      merchant: 'Pending Cafe',
      expenseDate: '2026-11-08',
      needsReview: true,
    });

    // period=all also has Sept 300.00: 6 entries, 33% proof, but budgetTotal/Remaining stay for 2026-11
    const allRes = await request(app)
      .get('/api/analytics/summary?period=all&month=2026-11')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(allRes.status).toBe(200);
    expect(allRes.body.spent).toBe('2799.00');
    expect(allRes.body.entryCount).toBe(6);
    expect(allRes.body.proofPercent).toBe(33);
    expect(allRes.body.budgetRemaining).toBe('-749.00');
    // User B isolation: only sees their own 5000.00 expense
    const userBRes = await request(app)
      .get('/api/analytics/summary?period=this_month&month=2026-11')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(userBRes.status).toBe(200);
    expect(userBRes.body.spent).toBe('5000.00');
    expect(userBRes.body.entryCount).toBe(1);
    expect(userBRes.body.reviewCount).toBe(0);
  });

  it('counts an undated entry on the day it was added, and an orphaned duplicate once', async () => {
    const read = async (path) =>
      (await request(app).get(`/api/analytics/${path}`).set('Authorization', `Bearer ${tokenA}`)).body;
    const pool = getPool();
    const before = (await read('summary?period=all')).spent;
    const added = await pool.query(
      `INSERT INTO expenses (user_id, amount, expense_date, logged_at, source, status) VALUES
         ($1, 50.50, null, '2025-03-31T20:00:00Z', 'text', 'NEEDS_REVIEW'), -- 1 April in India
         ($1, null, '2025-04-09', now(), 'text', 'NEEDS_REVIEW'),
         ($1, 10.00, '2025-04-02', now(), 'text', 'LOGGED')
       RETURNING id`,
      [userAId],
    );
    const ids = added.rows.map((row) => row.id);
    const april = await read('summary?month=2025-04');
    expect(april).toMatchObject({
      spent: '60.50',
      entryCount: 2,
      pending: { amount: '50.50', count: 1, withoutAmount: 1 },
    });
    expect((await read('summary?month=2025-03')).spent).toBe('0.00');
    const trends = await read('trends?month=2025-04');
    expect(trends.daily[0]).toEqual({ date: '2025-04-01', total: '50.50', pending: '50.50' });
    expect(trends.monthly.at(-1)).toEqual({ month: '2025-04', total: '60.50', pending: '50.50' });
    const patterns = await read('patterns?from=2025-04-01&to=2025-04-30');
    expect(patterns.dayOfWeek[1]).toEqual({ day: 'Tue', total: '50.50', pending: '50.50' });
    expect(patterns.timeOfDayPending.unknown).toBe('50.50');

    // A suspected duplicate counts only once its earlier entry is gone
    const copy = await pool.query(
      `INSERT INTO expenses (user_id, amount, expense_date, source, status, duplicate_of)
       VALUES ($1, 10.00, '2025-04-02', 'text', 'DUPLICATE_FLAGGED', $2) RETURNING id`,
      [userAId, ids[2]],
    );
    expect((await read('summary?month=2025-04')).spent).toBe('60.50');
    await pool.query('DELETE FROM expenses WHERE id = $1', [ids[2]]);
    expect(await read('summary?month=2025-04')).toMatchObject({
      spent: '60.50',
      pending: { amount: '60.50' },
    });

    await pool.query('DELETE FROM expenses WHERE id = ANY($1::uuid[])', [[...ids, copy.rows[0].id]]);
    expect((await read('summary?period=all')).spent).toBe(before);
  });

  it('returns zero-filled daily and 6-month trends', async () => {
    const res = await request(app)
      .get('/api/analytics/trends?month=2026-11')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    expect(res.body.month).toBe('2026-11');
    expect(res.body.daily).toHaveLength(30);
    expect(res.body.daily.find((d) => d.date === '2026-11-01').total).toBe('0.00');
    expect(res.body.daily.find((d) => d.date === '2026-11-02').total).toBe('400.00');
    expect(res.body.daily.find((d) => d.date === '2026-11-07').total).toBe('400.00'); // 250 + 150

    expect(res.body.daily.find((d) => d.date === '2026-11-08')).toEqual({
      date: '2026-11-08',
      total: '999.00',
      pending: '999.00',
    });
    expect(res.body.monthly).toEqual([
      { month: '2026-06', total: '0.00', pending: '0.00' },
      { month: '2026-07', total: '0.00', pending: '0.00' },
      { month: '2026-08', total: '0.00', pending: '0.00' },
      { month: '2026-09', total: '300.00', pending: '0.00' },
      { month: '2026-10', total: '0.00', pending: '0.00' },
      { month: '2026-11', total: '2499.00', pending: '999.00' },
    ]);
  });

  it('returns dayOfWeek and timeOfDay patterns including unknown', async () => {
    const res = await request(app)
      .get('/api/analytics/patterns?from=2026-11-01&to=2026-11-30')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    expect(res.body.dayOfWeek).toEqual([
      { day: 'Mon', total: '400.00', pending: '0.00' },
      { day: 'Tue', total: '0.00', pending: '0.00' },
      { day: 'Wed', total: '0.00', pending: '0.00' },
      { day: 'Thu', total: '0.00', pending: '0.00' },
      { day: 'Fri', total: '700.00', pending: '0.00' },
      { day: 'Sat', total: '400.00', pending: '0.00' },
      { day: 'Sun', total: '999.00', pending: '999.00' },
    ]);
    expect(res.body.timeOfDay).toEqual({
      morning: '1399.00', // 999.00 of it is in Review
      afternoon: '700.00',
      evening: '250.00',
      night: '0.00',
      unknown: '150.00',
    });
  });

  it('rejects invalid query parameters with 400 VALIDATION', async () => {
    const r1 = await request(app)
      .get('/api/analytics/summary?period=yearly')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(r1.status).toBe(400);
    expect(r1.body.error.code).toBe('VALIDATION');

    const r2 = await request(app)
      .get('/api/analytics/trends?month=2026-13')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(r2.status).toBe(400);

    const r3 = await request(app)
      .get('/api/analytics/patterns?from=not-a-date')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(r3.status).toBe(400);
  });
});
