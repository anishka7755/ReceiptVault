import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { closePool, getPool } from '../src/db/pool.js';

describe('C01 health and schema', () => {
  const app = createApp();

  beforeAll(async () => {
    await runMigrations(getPool());
  });

  afterAll(async () => {
    await closePool();
  });

  it('refuses to run if TEST_DATABASE_URL equals DATABASE_URL', () => {
    expect(process.env.TEST_DATABASE_URL).toBeTruthy();
    expect(process.env.TEST_DATABASE_URL).not.toBe(process.env.DATABASE_URL);
  });

  it('GET /api/health reads the database and returns ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, db: true });
  });

  it('applies all core tables from docs/schema.sql', async () => {
    const result = await getPool().query(`
      SELECT tablename
      FROM pg_tables
      WHERE schemaname = 'public'
    `);
    const tables = result.rows.map((row) => row.tablename);
    expect(tables).toEqual(
      expect.arrayContaining([
        'users',
        'refresh_tokens',
        'categories',
        'budgets',
        'expenses',
        'expense_events',
        'habit_prefs',
      ]),
    );
  });

  it('returns the unified error shape for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found.',
        fields: {},
      },
    });
  });
});
