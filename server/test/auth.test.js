import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { closePool, getPool } from '../src/db/pool.js';

describe('C02 auth', () => {
  const app = createApp();
  const testEmail = `c02-auth-${Date.now()}@example.in`;
  const password = 'strong-password-123';

  beforeAll(async () => {
    await runMigrations(getPool());
  });

  afterAll(async () => {
    await getPool().query(`DELETE FROM users WHERE email LIKE 'c02-auth-%'`);
    await closePool();
  });

  it('rejects registration with password shorter than 8 characters', async () => {
    const res = await request(app).post('/api/auth/register').send({
      email: testEmail,
      password: 'short',
      displayName: 'Aarav',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION');
    expect(res.body.error.fields.password).toBeTruthy();
  });

  it('registers user, sets httpOnly refresh cookie, and seeds 6 default categories', async () => {
    const res = await request(app).post('/api/auth/register').send({
      email: testEmail,
      password,
      displayName: 'Aarav Mehta',
    });

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe(testEmail);
    expect(res.body.user.displayName).toBe('Aarav Mehta');
    expect(res.body.accessToken).toBeTruthy();

    const cookies = res.headers['set-cookie'];
    expect(cookies).toBeDefined();
    const refreshCookie = cookies.find((c) => c.startsWith('rv_refresh='));
    expect(refreshCookie).toBeTruthy();
    expect(refreshCookie).toContain('HttpOnly');
    expect(refreshCookie).toContain('Path=/api/auth');
    expect(refreshCookie).toContain('SameSite=Lax');

    const catRes = await request(app)
      .get('/api/categories')
      .set('Authorization', `Bearer ${res.body.accessToken}`);
    expect(catRes.status).toBe(200);
    expect(catRes.body.categories).toHaveLength(6);
    expect(catRes.body.categories.map((c) => c.name).sort()).toEqual(
      ['Food', 'Transport', 'Shopping', 'Bills', 'Education', 'Other'].sort(),
    );
  });

  it('rejects duplicate email registration with 409 CONFLICT', async () => {
    const res = await request(app).post('/api/auth/register').send({
      email: testEmail.toUpperCase(),
      password,
      displayName: 'Duplicate',
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('returns the exact same 401 error for unknown email and wrong password', async () => {
    const unknownRes = await request(app).post('/api/auth/login').send({
      email: 'nonexistent-user@example.in',
      password,
    });
    const wrongPassRes = await request(app).post('/api/auth/login').send({
      email: testEmail,
      password: 'wrong-password',
    });

    expect(unknownRes.status).toBe(401);
    expect(wrongPassRes.status).toBe(401);
    expect(unknownRes.body).toEqual(wrongPassRes.body);
    expect(unknownRes.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('supports login, /me, rotating refresh token, and logout', async () => {
    const loginRes = await request(app).post('/api/auth/login').send({
      email: testEmail,
      password,
    });
    expect(loginRes.status).toBe(200);
    const cookie1 = loginRes.headers['set-cookie'][0];
    const token1 = loginRes.body.accessToken;

    const meUnauth = await request(app).get('/api/auth/me');
    expect(meUnauth.status).toBe(401);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token1}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe(testEmail);

    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookie1);
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.accessToken).toBeTruthy();
    const cookie2 = refreshRes.headers['set-cookie'][0];
    expect(cookie2).not.toBe(cookie1);

    // Logout revokes the active refresh token
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', cookie2);
    expect(logoutRes.status).toBe(204);

    const afterLogoutRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookie2);
    expect(afterLogoutRes.status).toBe(401);

    // The older token is also refused, even moments after it was exchanged
    const reuseRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookie1);
    expect(reuseRes.status).toBe(401);
  });
});
