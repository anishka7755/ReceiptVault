import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { closePool, getPool } from '../src/db/pool.js';
import { createLlmClient } from '../src/llm/llmClient.js';
import { createFakeProvider, makeFakeExtraction } from '../src/llm/fakeLlm.js';

describe('C04 text/voice intake, replies, answer, resolve, edit, delete, isolation', () => {
  const suffix = Date.now();
  const emailA = `c04-a-${suffix}@example.in`;
  const emailB = `c04-b-${suffix}@example.in`;
  const password = 'strong-password-123';

  let nextFakeResponse = () => JSON.stringify(makeFakeExtraction());
  const fakePrimary = createFakeProvider({
    handler: () => nextFakeResponse(),
  });
  const fakeFallback = createFakeProvider({
    name: 'fake-groq',
    model: 'fake-groq-model',
    supportsImages: false,
    handler: () => nextFakeResponse(),
  });

  const app = createApp({
    llmClient: createLlmClient({
      primary: fakePrimary,
      fallback: fakeFallback,
      timeoutMs: 2000,
    }),
  });

  let tokenA = '';
  let tokenB = '';
  let catTransportId = '';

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

    const catRes = await request(app)
      .get('/api/categories')
      .set('Authorization', `Bearer ${tokenA}`);
    const transport = catRes.body.categories.find((c) => c.name === 'Transport');
    catTransportId = transport.id;
  });

  afterAll(async () => {
    await getPool().query(`DELETE FROM users WHERE email LIKE 'c04-%'`);
    await closePool();
  });

  it('requires authentication and validates intake input', async () => {
    const unauth = await request(app).post('/api/intake/text').send({ note: 'Coffee 120 today' });
    expect(unauth.status).toBe(401);

    const empty = await request(app)
      .post('/api/intake/text')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ note: '   ' });
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('VALIDATION');

    const tooLong = await request(app)
      .post('/api/intake/text')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ note: 'a'.repeat(1001) });
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.error.code).toBe('VALIDATION');
  });

  it('logs a clear text note and voice transcript, returning logged reply and events', async () => {
    nextFakeResponse = () =>
      JSON.stringify(
        makeFakeExtraction({
          amount: 180,
          merchant: 'Blue Kettle Cafe',
          category_suggestion: 'Food',
          date_text: 'today',
        }),
      );

    const textRes = await request(app)
      .post('/api/intake/text')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ note: '180 at Blue Kettle Cafe today' });

    expect(textRes.status).toBe(200);
    expect(textRes.body.kind).toBe('logged');
    expect(textRes.body.message).toMatch(/^Done ✓ ₹180 at Blue Kettle Cafe · Food · \d{1,2} [A-Z][a-z]{2} \d{4}$/);
    expect(textRes.body.question).toBeUndefined();
    expect(textRes.body.duplicateOf).toBeUndefined();
    expect(textRes.body.actions).toEqual(['undo', 'edit']);
    expect(textRes.body.expense.status).toBe('LOGGED');
    expect(textRes.body.expense.amount).toBe('180.00');
    expect(textRes.body.expense.source).toBe('text');

    const detailRes = await request(app)
      .get(`/api/expenses/${textRes.body.expense.id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.events.map((e) => e.event)).toEqual(['created']);

    // Voice intake with a different amount so it is not flagged as near-duplicate
    nextFakeResponse = () =>
      JSON.stringify(
        makeFakeExtraction({
          amount: 240,
          merchant: 'Metro Rail',
          category_suggestion: 'Transport',
          date_text: 'today',
        }),
      );

    const voiceRes = await request(app)
      .post('/api/intake/voice')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ transcript: 'Metro Rail 240 today' });

    expect(voiceRes.status).toBe(200);
    expect(voiceRes.body.kind).toBe('logged');
    expect(voiceRes.body.expense.source).toBe('voice');
    expect(voiceRes.body.expense.amount).toBe('240.00');
  });

  it('asks one question at a time for missing amount then missing date, and logs after answers', async () => {
    nextFakeResponse = () =>
      JSON.stringify(
        makeFakeExtraction({
          amount: null,
          merchant: 'Chai Point',
          category_suggestion: 'Food',
          date_text: null,
        }),
      );

    const res1 = await request(app)
      .post('/api/intake/text')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ note: 'Chai Point' });

    expect(res1.status).toBe(200);
    expect(res1.body.kind).toBe('question');
    expect(res1.body.message).toBe('How much did you pay for Chai Point?');
    expect(res1.body.question.field).toBe('amount');
    expect(res1.body.question.chips.some((c) => c.value === 'later')).toBe(true);

    const expId = res1.body.expense.id;

    // Answer with unreadable value first -> held
    const badAns = await request(app)
      .post(`/api/expenses/${expId}/answer`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ field: 'amount', value: 'some rupees' });
    expect(badAns.status).toBe(200);
    expect(badAns.body.kind).toBe('held');

    // Answer with valid amount -> now asks for date
    const ansAmount = await request(app)
      .post(`/api/expenses/${expId}/answer`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ field: 'amount', value: '95' });
    expect(ansAmount.status).toBe(200);
    expect(ansAmount.body.kind).toBe('question');
    expect(ansAmount.body.message).toBe('When did you pay?');
    expect(ansAmount.body.question.field).toBe('date');
    const yesterdayChip = ansAmount.body.question.chips.find((c) => c.label === 'Yesterday');
    expect(yesterdayChip).toBeTruthy();

    // Answer with Yesterday chip -> logged!
    const ansDate = await request(app)
      .post(`/api/expenses/${expId}/answer`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ field: 'date', value: yesterdayChip.value });
    expect(ansDate.status).toBe(200);
    expect(ansDate.body.kind).toBe('logged');
    expect(ansDate.body.expense.status).toBe('LOGGED');
    expect(ansDate.body.expense.amount).toBe('95.00');
    expect(ansDate.body.expense.expenseDate).toBe(yesterdayChip.value);
  });

  it('asks confirmation for ungrounded amount and logs when confirmed', async () => {
    nextFakeResponse = () =>
      JSON.stringify(
        makeFakeExtraction({
          amount: 350,
          merchant: 'Auto Rickshaw',
          category_suggestion: 'Transport',
          date_text: 'today',
        }),
      );

    const res = await request(app)
      .post('/api/intake/text')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ note: 'Auto Rickshaw three fifty today' });

    expect(res.status).toBe(200);
    expect(res.body.kind).toBe('question');
    expect(res.body.message).toBe('Did you pay ₹350?');
    expect(res.body.question.field).toBe('confirm_amount');

    const confirmRes = await request(app)
      .post(`/api/expenses/${res.body.expense.id}/answer`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ field: 'confirm_amount', value: '350' });

    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.kind).toBe('logged');
    expect(confirmRes.body.expense.amount).toBe('350.00');
  });

  it('holds currency mismatch and AI failure in review, and resolves them', async () => {
    nextFakeResponse = () =>
      JSON.stringify(
        makeFakeExtraction({
          amount: 20,
          currency: 'USD',
          merchant: 'Cloud Host',
          date_text: 'today',
        }),
      );

    const heldRes = await request(app)
      .post('/api/intake/text')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ note: '$20 Cloud Host today' });

    expect(heldRes.status).toBe(200);
    expect(heldRes.body.kind).toBe('held');
    expect(heldRes.body.message).toBe('That is not rupees. I saved it in Review.');
    expect(heldRes.body.expense.status).toBe('NEEDS_REVIEW');

    const reviewList = await request(app)
      .get('/api/expenses/review')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(reviewList.status).toBe(200);
    expect(reviewList.body.items.some((i) => i.id === heldRes.body.expense.id)).toBe(true);

    // Resolve with log and converted INR amount
    const resolved = await request(app)
      .post(`/api/expenses/${heldRes.body.expense.id}/resolve`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        action: 'log',
        fields: { amount: '1700', categoryId: catTransportId },
      });
    expect(resolved.status).toBe(200);
    expect(resolved.body.expense.status).toBe('LOGGED');
    expect(resolved.body.expense.amount).toBe('1700.00');
    expect(resolved.body.expense.categorySource).toBe('user');

    // AI unavailable -> held, then discard
    nextFakeResponse = () => {
      const err = new Error('down');
      err.kind = 'NETWORK';
      throw err;
    };

    const aiFailRes = await request(app)
      .post('/api/intake/text')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ note: 'Snack 50 today' });
    expect(aiFailRes.status).toBe(200);
    expect(aiFailRes.body.kind).toBe('held');
    expect(aiFailRes.body.message).toBe('I could not read this right now. It is saved in Review.');

    const discardRes = await request(app)
      .post(`/api/expenses/${aiFailRes.body.expense.id}/resolve`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ action: 'discard' });
    expect(discardRes.status).toBe(200);
    expect(discardRes.body.expense).toBeNull();
  });

  it('flags near-duplicate, supports keep_both, edit, delete, and cross-user isolation', async () => {
    nextFakeResponse = () =>
      JSON.stringify(
        makeFakeExtraction({
          amount: 180,
          merchant: 'Blue Kettle Cafe',
          category_suggestion: 'Food',
          date_text: 'today',
        }),
      );

    // Same amount, merchant, and date as the first test's logged expense -> DUPLICATE_FLAGGED
    const dupRes = await request(app)
      .post('/api/intake/text')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ note: '180 at Blue Kettle Cafe today' });

    expect(dupRes.status).toBe(200);
    expect(dupRes.body.kind).toBe('duplicate');
    expect(dupRes.body.duplicateOf).toBeTruthy();
    expect(dupRes.body.actions).toEqual(['keep_both', 'discard']);

    const dupId = dupRes.body.expense.id;

    // Cross-user isolation: User B cannot view, edit, answer, resolve, or delete User A's expense
    const bGet = await request(app)
      .get(`/api/expenses/${dupId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(bGet.status).toBe(404);

    const bPatch = await request(app)
      .patch(`/api/expenses/${dupId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ merchant: 'Hacked' });
    expect(bPatch.status).toBe(404);

    const bAnswer = await request(app)
      .post(`/api/expenses/${dupId}/answer`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ field: 'amount', value: '180' });
    expect(bAnswer.status).toBe(404);

    const bResolve = await request(app)
      .post(`/api/expenses/${dupId}/resolve`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ action: 'keep_both' });
    expect(bResolve.status).toBe(404);

    const bDelete = await request(app)
      .delete(`/api/expenses/${dupId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(bDelete.status).toBe(404);

    const bReview = await request(app)
      .get('/api/expenses/review')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(bReview.status).toBe(200);
    expect(bReview.body.items).toHaveLength(0);

    // User A resolves with keep_both -> LOGGED
    const keepBothRes = await request(app)
      .post(`/api/expenses/${dupId}/resolve`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ action: 'keep_both' });
    expect(keepBothRes.status).toBe(200);
    expect(keepBothRes.body.expense.status).toBe('LOGGED');

    // User A edits the logged expense
    const editRes = await request(app)
      .patch(`/api/expenses/${dupId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ categoryId: catTransportId, note: 'Updated note' });
    expect(editRes.status).toBe(200);
    expect(editRes.body.expense.category.id).toBe(catTransportId);
    expect(editRes.body.expense.categorySource).toBe('user');
    expect(editRes.body.expense.note).toBe('Updated note');

    // User A deletes (Undo)
    const delRes = await request(app)
      .delete(`/api/expenses/${dupId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(delRes.status).toBe(204);

    const afterDel = await request(app)
      .get(`/api/expenses/${dupId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(afterDel.status).toBe(404);
  });
});
