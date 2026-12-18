import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { closePool, getPool } from '../src/db/pool.js';
import { createFakeProvider, makeFakeExtraction } from '../src/llm/fakeLlm.js';
import { createLlmClient } from '../src/llm/llmClient.js';
import { createFakeStorage } from '../src/storage/fakeStorage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_DIR = path.join(__dirname, 'fixtures', 'receipts');

describe('C06 image extraction with 3 synthetic fixture receipts', () => {
  const email = `c06-img-${Date.now()}@example.in`;
  const password = 'strong-password-123';

  let lastPrimaryArgs = null;
  let fallbackCalls = 0;
  let nextPrimaryHandler = () =>
    JSON.stringify(makeFakeExtraction({ is_receipt_like: true }));

  const fakePrimary = createFakeProvider({
    name: 'fake-gemini',
    model: 'fake-gemini-flash-lite',
    supportsImages: true,
    handler: (args) => {
      lastPrimaryArgs = args;
      return nextPrimaryHandler(args);
    },
  });

  const fakeFallback = createFakeProvider({
    name: 'fake-groq',
    model: 'fake-groq-text',
    supportsImages: false,
    handler: () => {
      fallbackCalls += 1;
      return JSON.stringify(makeFakeExtraction());
    },
  });

  const app = createApp({
    llmClient: createLlmClient({
      primary: fakePrimary,
      fallback: fakeFallback,
      timeoutMs: 2000,
    }),
    storageClient: createFakeStorage(),
  });

  let token = '';

  beforeAll(async () => {
    await runMigrations(getPool());
    const reg = await request(app).post('/api/auth/register').send({
      email,
      password,
      displayName: 'C06 Tester',
    });
    token = reg.body.accessToken;
  });

  afterAll(async () => {
    await getPool().query(`DELETE FROM users WHERE email = $1`, [email]);
    await closePool();
  });

  it('fixture 1 (clear receipt) logs validated fields and stores extraction metadata', async () => {
    const filePath = path.join(FIXTURE_DIR, 'receipt-clear.png');
    const buf = fs.readFileSync(filePath);

    nextPrimaryHandler = () =>
      JSON.stringify(
        makeFakeExtraction({
          amount: 250,
          currency: 'INR',
          merchant: 'Tiffin House',
          category_suggestion: 'Food',
          date_text: '15 Dec 2026',
          time_hint: '19:30',
          payment_method: 'UPI',
          confidence: { amount: 0.95, merchant: 0.95, date: 0.9 },
          is_receipt_like: true,
        }),
      );

    const res = await request(app)
      .post('/api/intake/image')
      .set('Authorization', `Bearer ${token}`)
      .attach('image', buf, 'receipt-clear.png');

    expect(res.status).toBe(200);
    expect(res.body.kind).toBe('logged');
    expect(res.body.expense.status).toBe('LOGGED');
    expect(res.body.expense.amount).toBe('250.00');
    expect(res.body.expense.merchant).toBe('Tiffin House');
    expect(res.body.expense.expenseDate).toBe('2026-12-15');
    expect(res.body.expense.hasProof).toBe(true);
    expect(lastPrimaryArgs?.image?.mimeType).toBe('image/png');
    expect(Buffer.isBuffer(lastPrimaryArgs?.image?.buffer)).toBe(true);

    const dbRow = await getPool().query(
      `SELECT extraction FROM expenses WHERE id = $1`,
      [res.body.expense.id],
    );
    expect(dbRow.rows[0].extraction._meta).toEqual(
      expect.objectContaining({
        provider: 'fake-gemini',
        model: 'fake-gemini-flash-lite',
        prompt_version: 'v2',
      }),
    );
    expect(typeof dbRow.rows[0].extraction._meta.latency_ms).toBe('number');
  });

  it('fixture 2 (unclear receipt) becomes NEEDS_REVIEW with question', async () => {
    const filePath = path.join(FIXTURE_DIR, 'receipt-unclear.png');
    const buf = fs.readFileSync(filePath);

    nextPrimaryHandler = () =>
      JSON.stringify(
        makeFakeExtraction({
          amount: null,
          currency: null,
          merchant: 'Corner Mart',
          category_suggestion: null,
          date_text: null,
          time_hint: null,
          payment_method: null,
          confidence: { amount: 0.2, merchant: 0.6, date: 0.1 },
          is_receipt_like: true,
        }),
      );

    const res = await request(app)
      .post('/api/intake/image')
      .set('Authorization', `Bearer ${token}`)
      .attach('image', buf, 'receipt-unclear.png');

    expect(res.status).toBe(200);
    expect(res.body.kind).toBe('question');
    expect(res.body.question.field).toBe('amount');
    expect(res.body.expense.status).toBe('NEEDS_REVIEW');
    expect(res.body.expense.reviewReason).toBe('MISSING_AMOUNT');
    expect(res.body.expense.hasProof).toBe(true);
  });

  it('fixture 3 (non-receipt image) becomes NEEDS_REVIEW NOT_A_RECEIPT', async () => {
    const filePath = path.join(FIXTURE_DIR, 'non-receipt.png');
    const buf = fs.readFileSync(filePath);

    nextPrimaryHandler = () =>
      JSON.stringify(
        makeFakeExtraction({
          amount: null,
          currency: null,
          merchant: null,
          category_suggestion: null,
          date_text: null,
          time_hint: null,
          payment_method: null,
          confidence: { amount: null, merchant: null, date: null },
          is_receipt_like: false,
        }),
      );

    const res = await request(app)
      .post('/api/intake/image')
      .set('Authorization', `Bearer ${token}`)
      .attach('image', buf, 'non-receipt.png');

    expect(res.status).toBe(200);
    expect(res.body.kind).toBe('held');
    expect(res.body.expense.status).toBe('NEEDS_REVIEW');
    expect(res.body.expense.reviewReason).toBe('NOT_A_RECEIPT');
    expect(res.body.expense.hasProof).toBe(true);
  });

  it('never sends image to text-only fallback and preserves proof as NEEDS_REVIEW on AI_UNAVAILABLE', async () => {
    const filePath = path.join(FIXTURE_DIR, 'receipt-clear.png');
    const buf = Buffer.concat([fs.readFileSync(filePath), Buffer.from('c06-ai-fail')]);
    fallbackCalls = 0;

    nextPrimaryHandler = () => {
      const err = new Error('Primary unavailable');
      err.kind = 'SERVER_ERROR';
      throw err;
    };

    const res = await request(app)
      .post('/api/intake/image')
      .set('Authorization', `Bearer ${token}`)
      .attach('image', buf, 'receipt-fail.png');

    expect(res.status).toBe(200);
    expect(fallbackCalls).toBe(0);
    expect(res.body.kind).toBe('held');
    expect(res.body.expense.status).toBe('NEEDS_REVIEW');
    expect(res.body.expense.reviewReason).toBe('AI_UNAVAILABLE');
    expect(res.body.expense.hasProof).toBe(true);
  });
});
