import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { closePool, getPool } from '../src/db/pool.js';
import { createFakeProvider, makeFakeExtraction } from '../src/llm/fakeLlm.js';
import { createLlmClient } from '../src/llm/llmClient.js';
import { createFakeStorage } from '../src/storage/fakeStorage.js';

const BASE_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

describe('C05 concurrency test: 50 parallel submissions of one file, repeated 3 times', () => {
  const fakePrimary = createFakeProvider({
    handler: () =>
      JSON.stringify(
        makeFakeExtraction({
          amount: 450,
          merchant: 'Concurrent Cafe',
          category_suggestion: 'Food',
          date_text: 'today',
          is_receipt_like: true,
        }),
      ),
  });
  const fakeFallback = createFakeProvider({
    name: 'fake-groq',
    model: 'fake-groq-model',
    supportsImages: false,
    handler: () => '{}',
  });
  const storageClient = createFakeStorage();

  const app = createApp({
    llmClient: createLlmClient({
      primary: fakePrimary,
      fallback: fakeFallback,
      timeoutMs: 2000,
    }),
    storageClient,
    disableRateLimit: true,
  });

  const createdUserIds = [];

  beforeAll(async () => {
    await runMigrations(getPool());
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await getPool().query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [createdUserIds]);
    }
    await closePool();
  }, 90000);

  it('creates exactly 1 original and 49 DUPLICATE_FLAGGED across 50 parallel uploads, repeated 3 times', async () => {
    const pool = getPool();

    for (let round = 1; round <= 3; round += 1) {
      const email = `c05-conc-r${round}-${Date.now()}@example.in`;
      const reg = await request(app).post('/api/auth/register').send({
        email,
        password: 'strong-password-123',
        displayName: `Concurrent User ${round}`,
      });
      expect(reg.status).toBe(201);
      const token = reg.body.accessToken;
      const userId = reg.body.user.id;
      createdUserIds.push(userId);

      const fileBuffer = Buffer.concat([BASE_PNG, Buffer.from(`round-${round}-${Date.now()}`)]);
      const sha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');

      const responses = await Promise.all(
        Array.from({ length: 50 }, (_, idx) =>
          request(app)
            .post('/api/intake/image')
            .set('Authorization', `Bearer ${token}`)
            .attach('image', fileBuffer, `receipt-${idx}.png`),
        ),
      );

      for (const res of responses) {
        expect(res.status).toBe(200);
      }

      const loggedCount = responses.filter((r) => r.body.kind === 'logged').length;
      const dupCount = responses.filter((r) => r.body.kind === 'duplicate').length;

      expect(loggedCount).toBe(1);
      expect(dupCount).toBe(49);

      const dbRes = await pool.query(
        `SELECT status, review_reason, COUNT(*)::int AS cnt
         FROM expenses
         WHERE user_id = $1 AND image_sha256 = $2
         GROUP BY status, review_reason`,
        [userId, sha256],
      );

      const countsByStatus = Object.fromEntries(
        dbRes.rows.map((row) => [`${row.status}:${row.review_reason ?? 'none'}`, row.cnt]),
      );
      expect(countsByStatus['LOGGED:none']).toBe(1);
      expect(countsByStatus['DUPLICATE_FLAGGED:EXACT_PROOF']).toBe(49);
    }
  }, 300000);
});
