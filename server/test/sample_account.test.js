import { createHash } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { closePool, getPool } from '../src/db/pool.js';
import { SAMPLE_EMAIL, SAMPLE_PASSWORD, resetSampleAccount } from '../src/db/sampleAccount.js';
import { buildSampleEntries } from '../src/db/sampleEntries.js';
import { createFakeStorage } from '../src/storage/fakeStorage.js';

describe('sample entries', () => {
  it('end yesterday, on any day of the year, with no accidental duplicates', () => {
    for (const day of ['2027-01-01', '2027-02-28', '2027-03-31', '2027-07-15']) {
      const entries = buildSampleEntries(new Date(`${day}T12:00:00+05:30`));
      const logged = entries.filter((entry) => entry.status === 'LOGGED');
      expect(logged.length).toBeGreaterThan(150);
      expect(logged.every((entry) => entry.date < day && entry.amount > 0)).toBe(true);
      const dayNumber = (entry) => Date.parse(entry.date) / 86400000;
      logged.forEach((a, i) =>
        logged.slice(i + 1).forEach((b) => {
          const same = a.merchant === b.merchant && a.amount === b.amount;
          expect(same && Math.abs(dayNumber(a) - dayNumber(b)) <= 1).toBe(false);
        }),
      );
    }
  });
});

describe('sample account', () => {
  const storageClient = createFakeStorage();
  const app = createApp({ storageClient, disableRateLimit: true });
  const makeReceipt = async (entry) => {
    const buffer = Buffer.from(JSON.stringify(entry));
    return { buffer, mimeType: 'image/jpeg', sha256: createHash('sha256').update(buffer).digest('hex') };
  };
  const reset = () => resetSampleAccount({ pool: getPool(), storageClient, makeReceipt });

  beforeAll(() => runMigrations(getPool()));
  afterAll(async () => {
    await getPool().query('DELETE FROM users WHERE email = $1', [SAMPLE_EMAIL]);
    await closePool();
  });

  it('can be signed in to, shows data everywhere, and can be made again', async () => {
    const first = await reset();
    const second = await reset();
    expect(second).toEqual(first);
    expect(second.receipts).toBe(40);

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: SAMPLE_EMAIL, password: SAMPLE_PASSWORD });
    expect(login.status).toBe(200);
    const get = (path) =>
      request(app).get(path).set('Authorization', `Bearer ${login.body.accessToken}`);

    const [review, suggestions, withProof] = await Promise.all([
      get('/api/expenses/review'),
      get('/api/suggestions'),
      get('/api/expenses?has_receipt=true'),
    ]);
    expect(review.status).toBe(200);
    expect(JSON.stringify(review.body)).toContain('NEAR_DUPLICATE');
    expect(JSON.stringify(suggestions.body)).toContain('Chai Point');
    expect(withProof.status).toBe(200);
  }, 120000);
});
