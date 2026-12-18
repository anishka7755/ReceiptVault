import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { closePool, getPool } from '../src/db/pool.js';
import { getTodayYmd } from '../src/rules/date.js';
import { createFakeStorage } from '../src/storage/fakeStorage.js';

const PASSWORD = 'strong-password-123';

describe('C09 review, CSV, settings and deletion', () => {
  const suffix = Date.now();
  const today = getTodayYmd('Asia/Kolkata');
  const storage = createFakeStorage();
  const app = createApp({ storageClient: storage, disableRateLimit: true });
  const brokenApp = createApp({ storageClient: createFakeStorage({ failDelete: true }) });
  let user;
  let other;

  const call = (who, method, path, body, target = app) =>
    request(target)[method](`/api${path}`).set('Authorization', `Bearer ${who.token}`).send(body);

  async function register(name) {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: `c09-${name}-${suffix}@example.in`, password: PASSWORD });
    return { id: res.body.user.id, token: res.body.accessToken };
  }

  async function insert(who, values) {
    const row = {
      merchant: 'Tiffin House',
      merchant_key: 'tiffin house',
      amount: '450.00',
      expense_date: today,
      source: 'text',
      status: 'LOGGED',
      review_reasons: [],
      ...values,
    };
    row.review_reason = row.review_reasons[0] ?? null;
    const columns = Object.keys(row);
    const res = await getPool().query(
      `INSERT INTO expenses (user_id, ${columns.join(', ')})
       VALUES ($1, ${columns.map((_, i) => `$${i + 2}`).join(', ')}) RETURNING id`,
      [who.id, ...Object.values(row)],
    );
    return res.rows[0].id;
  }

  const held = (reasons, values = {}) =>
    insert(user, { status: 'NEEDS_REVIEW', review_reasons: reasons, ...values });

  beforeAll(async () => {
    await runMigrations();
    user = await register('a');
    other = await register('b');
  });

  beforeEach(async () => {
    await getPool().query('DELETE FROM expenses WHERE user_id = ANY($1::uuid[])', [
      [user.id, other.id],
    ]);
  });

  afterAll(async () => {
    await getPool().query(`DELETE FROM users WHERE email LIKE 'c09-%-${suffix}@example.in'`);
    await closePool();
  });

  it('lists review entries with the earlier match and the amount that was read', async () => {
    const original = await insert(user, {});
    await insert(user, {
      status: 'DUPLICATE_FLAGGED',
      review_reasons: ['NEAR_DUPLICATE'],
      duplicate_of: original,
    });
    await held(['UNGROUNDED_AMOUNT'], { amount: null, extraction: '{"amount": 12000}' });
    await insert(other, { status: 'NEEDS_REVIEW', review_reasons: ['MISSING_DATE'], expense_date: null });

    const { body } = await call(user, 'get', '/expenses/review');
    expect(body.count).toBe(2);
    const duplicate = body.items.find((item) => item.status === 'DUPLICATE_FLAGGED');
    expect(duplicate.earlier).toMatchObject({ id: original, amount: '450.00' });
    const unclear = body.items.find((item) => item.status === 'NEEDS_REVIEW');
    expect(unclear.suggestedAmount).toEqual({ value: '12000.00', from: 'read' });
    expect(unclear).not.toHaveProperty('extraction');
  });

  it('keeps a fixed entry as a duplicate with the new values, then Keep both logs it', async () => {
    const original = await insert(user, {});
    const id = await held(['MISSING_AMOUNT'], { amount: null });
    const log = await call(user, 'post', `/expenses/${id}/resolve`, {
      action: 'log',
      fields: { amount: '450' },
    });
    expect(log.status).toBe(409);
    expect(log.body.duplicateOf.id).toBe(original);

    const saved = (await call(user, 'get', `/expenses/${id}`)).body;
    expect(saved.expense).toMatchObject({
      status: 'DUPLICATE_FLAGGED',
      amount: '450.00',
      reviewReasons: ['NEAR_DUPLICATE'],
    });
    expect(saved.events.at(-1).event).toBe('flagged_duplicate');

    const kept = await call(user, 'post', `/expenses/${id}/resolve`, { action: 'keep_both' });
    expect(kept.body.expense.status).toBe('LOGGED');
  });

  it('checks for duplicates when an edit completes a held entry', async () => {
    await insert(user, {});
    const id = await held(['MISSING_DATE'], { expense_date: null });
    const res = await call(user, 'patch', `/expenses/${id}`, { expenseDate: today });
    expect(res.body.expense.status).toBe('DUPLICATE_FLAGGED');
  });

  it('Keep both accepts a missing amount the user fills in', async () => {
    const original = await insert(user, {});
    const id = await insert(user, {
      status: 'DUPLICATE_FLAGGED',
      amount: null,
      review_reasons: ['EXACT_PROOF', 'MISSING_AMOUNT'],
      duplicate_of: original,
    });
    const res = await call(user, 'post', `/expenses/${id}/resolve`, {
      action: 'keep_both',
      fields: { amount: '75.50' },
    });
    expect(res.body.expense).toMatchObject({ status: 'LOGGED', amount: '75.50', reviewReasons: [] });
  });

  it('keeps the new entry instead, with the receipt and category of the earlier one', async () => {
    const food = (await call(user, 'get', '/categories')).body.categories[0];
    const photo = { has_proof: true, proof_url: 'fake://1', proof_public_id: 'keep-1' };
    const original = await insert(user, { ...photo, image_sha256: 'c'.repeat(64), category_id: food.id });
    const copy = { status: 'DUPLICATE_FLAGGED', review_reasons: ['NEAR_DUPLICATE'], duplicate_of: original };
    const id = await insert(user, copy);
    const third = await insert(user, copy);

    expect((await call(other, 'post', `/expenses/${id}/resolve`, { action: 'keep_new' })).status).toBe(404);
    const res = await call(user, 'post', `/expenses/${id}/resolve`, { action: 'keep_new' });
    expect(res.body.expense).toMatchObject({
      id,
      status: 'LOGGED',
      hasProof: true,
      duplicateOf: null,
      category: { id: food.id },
    });
    expect((await call(user, 'get', `/expenses/${original}`)).status).toBe(404);
    expect((await call(user, 'get', `/expenses/${third}`)).body.duplicateOf.id).toBe(id);
    expect(storage.calls.destroyedIds).not.toContain('keep-1');

    const logged = await call(user, 'post', `/expenses/${id}/resolve`, { action: 'keep_new' });
    expect(logged.status).toBe(409);
  });

  it('removes the photo of a replaced entry when the new one has its own', async () => {
    const proof = (n) => ({ has_proof: true, proof_url: 'fake://x', proof_public_id: `swap-${n}`, image_sha256: String(n).repeat(64) });
    const original = await insert(user, proof(1));
    const id = await insert(user, { ...proof(2), status: 'DUPLICATE_FLAGGED', review_reasons: ['NEAR_DUPLICATE'], duplicate_of: original });
    await call(user, 'post', `/expenses/${id}/resolve`, { action: 'keep_new' });
    expect(storage.calls.destroyedIds).toContain('swap-1');
    expect(storage.calls.destroyedIds).not.toContain('swap-2');
  });

  it('logs "not a receipt" only when the user confirms', async () => {
    const id = await held(['NOT_A_RECEIPT']);
    const resolve = (fields) =>
      call(user, 'post', `/expenses/${id}/resolve`, { action: 'log', fields });
    expect((await resolve({})).status).toBe(400);
    expect((await resolve({ confirmReceipt: true })).body.expense.status).toBe('LOGGED');
  });

  it('exports the current search as CSV, safe for spreadsheets', async () => {
    await insert(user, { note: 'a "quoted", note\nwith lines', expense_time: '20:42' });
    await insert(user, { merchant: '=HYPERLINK("http://x")', amount: '10.00', note: '+1', expense_date: '2025-01-02' });
    await insert(user, { merchant: '@cmd', amount: '11.00', note: '-2', expense_date: '2025-01-01' });
    await insert(other, { merchant: 'Secret Shop' });

    const res = await call(user, 'get', '/export.csv');
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['cache-control']).toContain('private');
    expect(res.text.replace('\uFEFF', '').split('\r\n')).toEqual([
      'date,time,merchant,category,amount,currency,status,note,has_receipt',
      `${today},20:42,Tiffin House,,450.00,INR,LOGGED,"a ""quoted"", note\nwith lines",no`,
      `2025-01-02,,"'=HYPERLINK(""http://x"")",,10.00,INR,LOGGED,'+1,no`,
      `2025-01-01,,'@cmd,,11.00,INR,LOGGED,'-2,no`,
      '',
    ]);
    expect(res.text).not.toContain('Secret Shop');

    const filtered = await call(user, 'get', '/export.csv?q=over%20400&status=LOGGED');
    expect(filtered.text.trim().split('\r\n')[1]).toContain('Tiffin House');
    expect(filtered.text).not.toContain('cmd');
    expect((await request(app).get('/api/export.csv')).status).toBe(401);
  });

  it('reads and changes settings, and rejects an unknown timezone', async () => {
    const changed = await call(user, 'patch', '/settings', {
      timezone: 'Europe/London',
      habitsEnabled: false,
    });
    expect(changed.body.settings).toMatchObject({
      timezone: 'Europe/London',
      currency: 'INR',
      habitsEnabled: false,
      suggestionsEnabled: true,
    });
    expect((await call(user, 'get', '/settings')).body).toEqual(changed.body);
    expect((await call(other, 'get', '/settings')).body.settings.timezone).toBe('Asia/Kolkata');
    expect((await call(user, 'patch', '/settings', { timezone: 'Mars/Base' })).status).toBe(400);
  });

  it('deletes the account only with the password and DELETE, photos first', async () => {
    const leaver = await register('leaver');
    const proof = {
      has_proof: true,
      proof_url: 'fake://p',
      image_sha256: 'a'.repeat(64),
    };
    await insert(leaver, { ...proof, proof_public_id: 'photo-1' });
    await insert(leaver, { ...proof, proof_public_id: 'photo-1', dup_override: true });
    await insert(leaver, { ...proof, proof_public_id: 'photo-2', image_sha256: 'b'.repeat(64) });

    const wrong = await call(leaver, 'delete', '/me', { password: 'nope', confirm: 'DELETE' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.fields.password).toBeTruthy();
    const unconfirmed = await call(leaver, 'delete', '/me', { password: PASSWORD, confirm: 'delete' });
    expect(unconfirmed.status).toBe(400);

    const body = { password: PASSWORD, confirm: 'DELETE' };
    const failed = await call(leaver, 'delete', '/me', body, brokenApp);
    expect(failed.status).toBe(502);
    expect((await call(leaver, 'get', '/expenses')).body.total).toBe(3);

    const done = await call(leaver, 'delete', '/me', body);
    expect(done.status).toBe(204);
    const deleted = storage.calls.destroyedIds.filter((photo) => photo.startsWith('photo-'));
    expect(deleted.sort()).toEqual(['photo-1', 'photo-2']);
    for (const table of ['expenses', 'categories', 'refresh_tokens']) {
      const left = await getPool().query(`SELECT 1 FROM ${table} WHERE user_id = $1`, [leaver.id]);
      expect(left.rowCount).toBe(0);
    }
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: `c09-leaver-${suffix}@example.in`, password: PASSWORD });
    expect(login.status).toBe(401);
  });
});
