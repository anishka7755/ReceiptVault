import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { closePool, getPool } from '../src/db/pool.js';
import { createFakeProvider, makeFakeExtraction } from '../src/llm/fakeLlm.js';
import { createLlmClient } from '../src/llm/llmClient.js';
import { insertExpenseWithSavepoint } from '../src/services/duplicates.js';
import { acquireUserLock } from '../src/services/expenseModel.js';
import { createFakeStorage } from '../src/storage/fakeStorage.js';

// Minimal valid 1x1 PNG
const VALID_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

const VALID_PNG_2 = Buffer.concat([VALID_PNG, Buffer.from('0001', 'hex')]);
const VALID_PNG_3 = Buffer.concat([VALID_PNG, Buffer.from('0002', 'hex')]);

describe('C05 receipt upload, private proof, duplicates, keep_both, shared delete', () => {
  const suffix = Date.now();
  const emailA = `c05-a-${suffix}@example.in`;
  const emailB = `c05-b-${suffix}@example.in`;
  const password = 'strong-password-123';

  let nextFakeResponse = () =>
    JSON.stringify(
      makeFakeExtraction({
        amount: 320,
        merchant: 'Blue Tokai',
        category_suggestion: 'Food',
        date_text: 'today',
        is_receipt_like: true,
      }),
    );

  const fakePrimary = createFakeProvider({
    handler: () => nextFakeResponse(),
  });
  const fakeFallback = createFakeProvider({
    name: 'fake-groq',
    model: 'fake-groq-model',
    supportsImages: false,
    handler: () => nextFakeResponse(),
  });

  const storageClient = createFakeStorage();

  const app = createApp({
    llmClient: createLlmClient({
      primary: fakePrimary,
      fallback: fakeFallback,
      timeoutMs: 2000,
    }),
    storageClient,
  });

  let tokenA = '';
  let tokenB = '';
  let userAId = '';

  beforeAll(async () => {
    await runMigrations(getPool());

    const regA = await request(app).post('/api/auth/register').send({
      email: emailA,
      password,
      displayName: 'User A',
    });
    tokenA = regA.body.accessToken;
    userAId = regA.body.user.id;

    const regB = await request(app).post('/api/auth/register').send({
      email: emailB,
      password,
      displayName: 'User B',
    });
    tokenB = regB.body.accessToken;
  });

  afterAll(async () => {
    await getPool().query(`DELETE FROM users WHERE email LIKE 'c05-%'`);
    await closePool();
  });

  it('rejects wrong file type (415) and oversize file (413)', async () => {
    const badType = await request(app)
      .post('/api/intake/image')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('image', Buffer.from('not an image'), 'receipt.txt');

    expect(badType.status).toBe(415);
    expect(badType.body.error.code).toBe('BAD_FILE_TYPE');

    const tooLarge = Buffer.concat([VALID_PNG, Buffer.alloc(10 * 1024 * 1024)]);
    const oversize = await request(app)
      .post('/api/intake/image')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('image', tooLarge, 'huge.png');

    expect(oversize.status).toBe(413);
    expect(oversize.body.error.code).toBe('FILE_TOO_LARGE');
  });

  it('uploads valid receipt, serves private proof only to owner, and skips re-upload on exact duplicate', async () => {
    const uploadsBefore = storageClient.calls.upload;

    const first = await request(app)
      .post('/api/intake/image')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('image', VALID_PNG, 'receipt.png');

    expect(first.status).toBe(200);
    expect(first.body.kind).toBe('logged');
    expect(first.body.expense.hasProof).toBe(true);
    expect(first.body.expense.proofUrl).toBeUndefined();
    expect(storageClient.calls.upload).toBe(uploadsBefore + 1);

    const firstId = first.body.expense.id;

    // Owner can fetch proof bytes with Cache-Control: private
    const proofOwner = await request(app)
      .get(`/api/expenses/${firstId}/proof`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(proofOwner.status).toBe(200);
    expect(proofOwner.headers['cache-control']).toContain('private');
    expect(proofOwner.headers['content-type']).toContain('image/png');
    expect(Buffer.compare(proofOwner.body, VALID_PNG)).toBe(0);

    // Another user cannot fetch proof
    const proofOther = await request(app)
      .get(`/api/expenses/${firstId}/proof`)
      .set('Authorization', `Bearer ${tokenB}`);

    expect(proofOther.status).toBe(404);

    // Exact duplicate skips storage upload and flags DUPLICATE_FLAGGED
    const second = await request(app)
      .post('/api/intake/image')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('image', VALID_PNG, 'receipt-copy.png');

    expect(second.status).toBe(200);
    expect(second.body.kind).toBe('duplicate');
    expect(second.body.expense.status).toBe('DUPLICATE_FLAGGED');
    expect(second.body.expense.reviewReasons).toContain('EXACT_PROOF');
    expect(second.body.duplicateOf.id).toBe(firstId);
    expect(storageClient.calls.upload).toBe(uploadsBefore + 1);

    const secondId = second.body.expense.id;

    // keep_both resolves duplicate and sets dup_override = true
    const keepBoth = await request(app)
      .post(`/api/expenses/${secondId}/resolve`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ action: 'keep_both' });

    expect(keepBoth.status).toBe(200);
    expect(keepBoth.body.expense.status).toBe('LOGGED');

    // Shared-image delete: deleting first does NOT destroy proof in storage
    const destroysBefore = storageClient.calls.destroy;
    const delFirst = await request(app)
      .delete(`/api/expenses/${firstId}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(delFirst.status).toBe(204);
    expect(storageClient.calls.destroy).toBe(destroysBefore);

    // Deleting the last row referencing that proof DOES destroy proof in storage
    const delSecond = await request(app)
      .delete(`/api/expenses/${secondId}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(delSecond.status).toBe(204);
    expect(storageClient.calls.destroy).toBe(destroysBefore + 1);
  });

  it('attaches proof later without calling LLM and rejects duplicate hash with 409', async () => {
    const textRes = await request(app)
      .post('/api/intake/text')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ note: 'Paid 320 at Blue Tokai today' });

    expect(textRes.status).toBe(200);
    const textExpenseId = textRes.body.expense.id;
    expect(textRes.body.expense.hasProof).toBe(false);

    // Upload a different receipt first so its hash is already taken
    const existingUpload = await request(app)
      .post('/api/intake/image')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('image', VALID_PNG_2, 'taken.png');

    expect(existingUpload.status).toBe(200);

    // Attaching the taken receipt to textExpenseId returns 409 with duplicateOf
    const conflictAttach = await request(app)
      .post(`/api/expenses/${textExpenseId}/proof`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('image', VALID_PNG_2, 'taken.png');

    expect(conflictAttach.status).toBe(409);
    expect(conflictAttach.body.error.code).toBe('CONFLICT');
    expect(conflictAttach.body.duplicateOf.id).toBe(existingUpload.body.expense.id);

    // Attaching a fresh receipt succeeds without calling LLM
    const llmCallsBefore = fakePrimary.calls.length;
    const attachOk = await request(app)
      .post(`/api/expenses/${textExpenseId}/proof`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('image', VALID_PNG_3, 'fresh.png');

    expect(attachOk.status).toBe(200);
    expect(attachOk.body.expense.hasProof).toBe(true);
    expect(fakePrimary.calls.length).toBe(llmCallsBefore);
  });

  it('handles SAVEPOINT rollback on exp_user_hash_uq unique violation', async () => {
    const pool = getPool();
    const client = await pool.connect();
    const uniqueHash = 'a'.repeat(64);
    try {
      await client.query('BEGIN');
      await acquireUserLock(client, userAId);

      const first = await insertExpenseWithSavepoint(client, {
        userId: userAId,
        categoryId: null,
        categorySource: null,
        amountStr: '100.00',
        currency: 'INR',
        merchant: 'Savepoint Test',
        merchantKey: 'savepoint test',
        note: null,
        expenseDate: '2026-11-20',
        expenseTime: null,
        loggedAt: new Date(),
        source: 'upload',
        hasProof: true,
        proofUrl: 'fake://proofs/sp-1',
        proofPublicId: 'fake/proofs/sp-1',
        imageSha256: uniqueHash,
        status: 'LOGGED',
        reviewReason: null,
        reviewReasons: [],
        duplicateOfId: null,
        rawInput: null,
        extractionJson: null,
        promptVersion: 'v1',
      });
      expect(first.wasSavepointFallback).toBe(false);

      // Force a second LOGGED insert with the same hash to trigger 23505 -> savepoint fallback
      const second = await insertExpenseWithSavepoint(client, {
        userId: userAId,
        categoryId: null,
        categorySource: null,
        amountStr: '100.00',
        currency: 'INR',
        merchant: 'Savepoint Test',
        merchantKey: 'savepoint test',
        note: null,
        expenseDate: '2026-11-20',
        expenseTime: null,
        loggedAt: new Date(),
        source: 'upload',
        hasProof: true,
        proofUrl: 'fake://proofs/sp-1',
        proofPublicId: 'fake/proofs/sp-1',
        imageSha256: uniqueHash,
        status: 'LOGGED',
        reviewReason: null,
        reviewReasons: [],
        duplicateOfId: null,
        rawInput: null,
        extractionJson: null,
        promptVersion: 'v1',
      });
      expect(second.wasSavepointFallback).toBe(true);
      expect(second.status).toBe('DUPLICATE_FLAGGED');
      expect(second.reviewReasons).toContain('EXACT_PROOF');
      expect(second.duplicateOfObj.id).toBe(first.expenseId);

      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });
});
