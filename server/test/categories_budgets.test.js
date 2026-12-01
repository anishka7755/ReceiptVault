import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { closePool, getPool } from '../src/db/pool.js';

describe('C02 categories and budgets', () => {
  const app = createApp();
  const suffix = Date.now();
  const emailA = `c02-cat-a-${suffix}@example.in`;
  const emailB = `c02-cat-b-${suffix}@example.in`;
  const password = 'strong-password-123';

  let tokenA = '';
  let tokenB = '';
  let customCatId = '';
  let budgetId = '';

  beforeAll(async () => {
    await runMigrations(getPool());

    const regA = await request(app).post('/api/auth/register').send({
      email: emailA,
      password,
      displayName: 'User A',
    });
    tokenA = regA.body.accessToken;

    const regB = await request(app).post('/api/auth/register').send({
      email: emailB,
      password,
      displayName: 'User B',
    });
    tokenB = regB.body.accessToken;
  });

  afterAll(async () => {
    await getPool().query(`DELETE FROM users WHERE email LIKE 'c02-cat-%'`);
    await closePool();
  });

  it('requires auth for categories and budgets', async () => {
    const catRes = await request(app).get('/api/categories');
    expect(catRes.status).toBe(401);

    const budRes = await request(app).get('/api/budgets?month=2026-11');
    expect(budRes.status).toBe(401);
  });

  it('creates, updates, enforces uniqueness, and isolates categories', async () => {
    const createRes = await request(app)
      .post('/api/categories')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Health', color: '#2A4E34' });
    expect(createRes.status).toBe(201);
    customCatId = createRes.body.category.id;

    // Case-insensitive uniqueness per user
    const dupRes = await request(app)
      .post('/api/categories')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'health' });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('CONFLICT');

    // Another user CAN create a category with the same name
    const userBCreate = await request(app)
      .post('/api/categories')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ name: 'Health' });
    expect(userBCreate.status).toBe(201);

    // User B cannot update or delete User A's category (404)
    const crossPatch = await request(app)
      .patch(`/api/categories/${customCatId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ name: 'Hacked' });
    expect(crossPatch.status).toBe(404);

    const crossDelete = await request(app)
      .delete(`/api/categories/${customCatId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(crossDelete.status).toBe(404);

    // User A can update their own category
    const patchRes = await request(app)
      .patch(`/api/categories/${customCatId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Medical' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.category.name).toBe('Medical');
  });

  it('upserts, lists, deletes, and isolates budgets', async () => {
    const put1 = await request(app)
      .put('/api/budgets')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ categoryId: customCatId, month: '2026-11', limit: '4500' });
    expect(put1.status).toBe(200);
    expect(put1.body.budget.limit).toBe('4500.00');
    expect(put1.body.budget.month).toBe('2026-11');
    budgetId = put1.body.budget.id;

    // Upsert same category + month updates limit
    const put2 = await request(app)
      .put('/api/budgets')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ categoryId: customCatId, month: '2026-11', limit: '6000.50' });
    expect(put2.status).toBe(200);
    expect(put2.body.budget.id).toBe(budgetId);
    expect(put2.body.budget.limit).toBe('6000.50');

    const listRes = await request(app)
      .get('/api/budgets?month=2026-11')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.budgets).toHaveLength(1);
    expect(listRes.body.budgets[0].limit).toBe('6000.50');

    // Cross-user isolation: User B cannot set a budget on User A's category
    const crossPut = await request(app)
      .put('/api/budgets')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ categoryId: customCatId, month: '2026-11', limit: '1000' });
    expect(crossPut.status).toBe(404);

    // Cross-user isolation: User B cannot delete User A's budget
    const crossDel = await request(app)
      .delete(`/api/budgets/${budgetId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(crossDel.status).toBe(404);

    // User A deletes budget and category
    const delBud = await request(app)
      .delete(`/api/budgets/${budgetId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(delBud.status).toBe(204);

    const delCat = await request(app)
      .delete(`/api/categories/${customCatId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(delCat.status).toBe(204);
  });
});
