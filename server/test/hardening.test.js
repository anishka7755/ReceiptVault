import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { closePool, getPool } from '../src/db/pool.js';
import { createFakeProvider } from '../src/llm/fakeLlm.js';
import { createLlmClient } from '../src/llm/llmClient.js';

const PASSWORD = 'strong-password-123';

describe('bad input and sessions', () => {
  const tag = `hard-${Date.now()}`;
  const llmClient = createLlmClient({ primary: createFakeProvider(), timeoutMs: 1000 });
  const app = createApp({ llmClient, disableRateLimit: true });
  let token;
  let cookie;

  const register = (name, changes = {}) =>
    request(app)
      .post('/api/auth/register')
      .send({ email: `${tag}-${name}@example.in`, password: PASSWORD, ...changes });
  const call = (method, path, body) =>
    request(app)[method](`/api${path}`).set('Authorization', `Bearer ${token}`).send(body);
  const refresh = (value) => request(app).post('/api/auth/refresh').set('Cookie', value);
  const cookieOf = (res) => res.headers['set-cookie'][0].split(';')[0];

  beforeAll(async () => {
    await runMigrations();
    const res = await register('a');
    token = res.body.accessToken;
    cookie = cookieOf(res);
  });
  afterAll(async () => {
    await getPool().query('DELETE FROM users WHERE email LIKE $1', [`${tag}%`]);
    await closePool();
  });

  it('answers unreadable requests with 4xx, never 500', async () => {
    const broken = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{bad');
    expect(broken.status).toBe(400);
    expect((await call('post', '/intake/text', { note: 'x'.repeat(200000) })).status).toBe(413);
    expect((await call('delete', '/habits/%E0%A4%A')).status).toBe(400);
    expect((await call('get', '/analytics/summary?month=0000-01')).status).toBe(400);
    expect((await call('get', '/analytics/patterns?from=2026-02-31')).status).toBe(400);
    expect((await call('post', '/categories', { name: 'a\u0000b' })).body.category.name).toBe('ab');
  });

  it('refuses amounts and times that cannot be stored', async () => {
    const { expense } = (await call('post', '/intake/text', { note: 'cafe 180 today' })).body;
    for (const change of [{ amount: 0.001 }, { expenseTime: '25:99' }]) {
      expect((await call('patch', `/expenses/${expense.id}`, change)).status).toBe(400);
    }
  });

  it('refuses a password bcrypt would cut short', async () => {
    expect((await register('long', { password: 'é'.repeat(40) })).status).toBe(400);
  });

  it('limits how many categories one user can make', async () => {
    const user = (await getPool().query('SELECT id FROM users WHERE email = $1', [`${tag}-a@example.in`])).rows[0];
    await getPool().query(
      `INSERT INTO categories (user_id, name) SELECT $1, 'c' || n FROM generate_series(1, 60) n`,
      [user.id],
    );
    expect((await call('post', '/categories', { name: 'one more' })).status).toBe(409);
  });

  it('lets a lost reply or second tab refresh again, but ends every session on later reuse', async () => {
    const tabs = await Promise.all([refresh(cookie), refresh(cookie)]);
    expect(tabs.map((res) => res.status)).toEqual([200, 200]);

    await getPool().query(
      `UPDATE refresh_tokens SET rotated_at = now() - interval '2 minutes' WHERE rotated_at IS NOT NULL`,
    );
    expect((await refresh(cookie)).status).toBe(401);
    expect((await refresh(cookieOf(tabs[0]))).status).toBe(401);
  });

  it('keeps the sign-in cookie when the database fails, and drops it when the session is over', async () => {
    const connect = vi.spyOn(getPool(), 'connect').mockRejectedValueOnce(new Error('database asleep'));
    const failed = await refresh(cookie);
    connect.mockRestore();
    expect(failed.status).toBe(500);
    expect(failed.headers['set-cookie']).toBeUndefined();

    const over = await refresh('rv_refresh=unknown');
    expect(over.status).toBe(401);
    expect(over.headers['set-cookie'][0]).toMatch(/^rv_refresh=;/);
  });

  it('does not bring a session back after signing out', async () => {
    const first = cookieOf(await register('out'));
    await request(app).post('/api/auth/logout').set('Cookie', first);
    expect((await refresh(first)).status).toBe(401);
  });

  it('treats a token of a deleted account as signed out', async () => {
    const gone = (await register('gone')).body.accessToken;
    await getPool().query('DELETE FROM users WHERE email = $1', [`${tag}-gone@example.in`]);
    const res = await request(app)
      .post('/api/categories')
      .set('Authorization', `Bearer ${gone}`)
      .send({ name: 'x' });
    expect(res.status).toBe(401);
  });
});
