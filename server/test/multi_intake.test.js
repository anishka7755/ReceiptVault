import fs from 'node:fs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { closePool, getPool } from '../src/db/pool.js';
import { createFakeProvider, makeFakeExtraction } from '../src/llm/fakeLlm.js';
import { createLlmClient } from '../src/llm/llmClient.js';
import { hasCurrencyMismatch } from '../src/rules/currency.js';
import { pickNotePart } from '../src/rules/note.js';
import { createFakeStorage } from '../src/storage/fakeStorage.js';

const fixture = (name) =>
  fs.readFileSync(new URL(`./fixtures/receipts/${name}`, import.meta.url));

function expense(changes) {
  const fields = { source_text: null, ...makeFakeExtraction(changes) };
  delete fields.is_receipt_like; // belongs to the whole answer, not to one expense
  return fields;
}
const answer = (expenses, is_receipt_like = null) => JSON.stringify({ expenses, is_receipt_like });

describe('rules for several expenses', () => {
  it('uses a part of the note only when it is really in the note', () => {
    const note = 'Chai 20,  samosa 30';
    expect(pickNotePart(note, 'samosa 30')).toBe('samosa 30');
    expect(pickNotePart(note, 'chai 20, samosa 30')).toBe('chai 20, samosa 30');
    expect(pickNotePart(note, 'pizza 900')).toBe(note);
    expect(pickNotePart(note, null)).toBe(note);
    expect(pickNotePart(null, 'x')).toBeNull();
  });

  it('accepts the ways receipts write rupees', () => {
    for (const extractionCurrency of ['INR', '₹', 'Rs', 'Rs.', 'rupees']) {
      expect(hasCurrencyMismatch({ extractionCurrency })).toBe(false);
    }
    expect(hasCurrencyMismatch({ extractionCurrency: '$' })).toBe(true);
  });
});

describe('several expenses from one message or file', () => {
  const email = `multi-${Date.now()}@example.in`;
  let reply = '';
  let storage;
  let app;
  let token;
  let userId;
  const provider = createFakeProvider({ handler: () => reply });

  const call = (method, path, body) =>
    request(app)[method](`/api${path}`).set('Authorization', `Bearer ${token}`).send(body);
  const say = (note) => call('post', '/intake/text', { note });
  const upload = (buffer, name = 'receipt.png') =>
    request(app)
      .post('/api/intake/image')
      .set('Authorization', `Bearer ${token}`)
      .attach('image', buffer, name);
  function startApp(storageOptions) {
    storage = createFakeStorage(storageOptions);
    const llmClient = createLlmClient({ primary: provider, timeoutMs: 1000 });
    app = createApp({ llmClient, storageClient: storage, disableRateLimit: true });
  }

  beforeAll(async () => {
    await runMigrations();
    startApp();
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email, password: 'strong-password-123' });
    token = res.body.accessToken;
    userId = res.body.user.id;
  });

  beforeEach(async () => {
    startApp();
    await getPool().query('DELETE FROM expenses WHERE user_id = $1', [userId]);
  });

  afterAll(async () => {
    await getPool().query('DELETE FROM users WHERE id = $1', [userId]);
    await closePool();
  });

  it('records every expense of one message, each with its own words', async () => {
    reply = answer([
      expense({ amount: 20, merchant: 'chai', source_text: 'chai 20' }),
      expense({ amount: 30, merchant: 'samosa', source_text: 'samosa 30' }),
      expense({ amount: 80, merchant: 'auto', category_suggestion: 'Transport', source_text: 'auto 80' }),
    ]);
    const note = 'today chai 20, samosa 30 and auto 80';
    const res = await say(note);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      kind: 'multi',
      message: 'I found 3 expenses.',
      sharedQuestion: null,
    });
    expect(res.body.replies.map((r) => [r.kind, r.expense.amount, r.expense.note])).toEqual([
      ['logged', '20.00', 'chai 20'],
      ['logged', '30.00', 'samosa 30'],
      ['logged', '80.00', 'auto 80'],
    ]);

    // Searching one does not bring up the others, and the whole message is kept
    expect((await call('get', '/expenses?q=samosa')).body.total).toBe(1);
    const stored = await getPool().query(
      `SELECT extraction->'_meta'->>'full_note' AS note FROM expenses WHERE user_id = $1`,
      [userId],
    );
    expect(stored.rows.map((r) => r.note)).toEqual([note, note, note]);
  });

  it('asks for a shared date once, and still checks each amount', async () => {
    reply = answer([
      expense({ amount: 20, merchant: 'chai', date_text: null }),
      expense({ amount: 30, merchant: 'samosa', date_text: null }),
      expense({ amount: 999, merchant: 'ghost', date_text: null }),
      expense({ amount: null, merchant: 'rent', date_text: null }),
    ]);
    const res = await say('chai 20 samosa 30 and paid rent');
    const [chai, samosa, ghost, rent] = res.body.replies;
    expect(res.body.sharedQuestion).toMatchObject({
      field: 'date',
      message: 'When did you pay for these 2?',
      expenseIds: [chai.expense.id, samosa.expense.id],
    });
    expect(ghost).toMatchObject({ kind: 'question', question: { field: 'confirm_amount' } });
    expect(ghost.expense.amount).toBeNull();
    expect(rent).toMatchObject({ kind: 'question', question: { field: 'amount' } });
  });

  it('saves all of them or none', async () => {
    reply = answer([expense({ amount: 20 }), expense({ amount: 30, time_hint: '09:00' })]);
    const pool = getPool();
    await pool.query(
      `ALTER TABLE expenses ADD CONSTRAINT tmp_multi_fail CHECK (user_id <> '${userId}' OR amount <> 30) NOT VALID`,
    );
    try {
      expect((await say('today chai 20 and samosa 30')).status).toBe(500);
    } finally {
      await pool.query('ALTER TABLE expenses DROP CONSTRAINT tmp_multi_fail');
    }
    expect((await call('get', '/expenses')).body.total).toBe(0);
  });

  it('records each payment of one screenshot with the same proof', async () => {
    reply = answer(
      [
        expense({ amount: 40, merchant: 'Chai Point', date_text: '14 December 2026' }),
        expense({ amount: 230, merchant: 'City Cabs', date_text: '14 December 2026' }),
      ],
      true,
    );
    const first = await upload(fixture('payment-history.png'));
    expect(first.body.replies.map((r) => r.kind)).toEqual(['logged', 'logged']);
    const ids = first.body.replies.map((r) => r.expense.id);
    for (const id of ids) {
      expect((await call('get', `/expenses/${id}/proof`)).status).toBe(200);
    }

    // The same file again is one question, not two more entries
    const again = await upload(fixture('payment-history.png'));
    expect(again.body).toMatchObject({ kind: 'duplicate', expense: { reviewReason: 'EXACT_PROOF' } });
    expect(storage.calls.upload).toBe(1);

    // The shared photo goes only with its last entry
    await call('delete', `/expenses/${again.body.expense.id}`);
    await call('delete', `/expenses/${ids[0]}`);
    expect(storage.calls.destroy).toBe(0);
    await call('delete', `/expenses/${ids[1]}`);
    expect(storage.calls.destroy).toBe(1);
  });

  it('accepts a PDF and serves it back as a PDF', async () => {
    reply = answer([expense({ amount: 2450.5, merchant: 'Bright Power' })], true);
    const res = await upload(fixture('invoice.pdf'), 'invoice.pdf');
    expect(res.body).toMatchObject({ kind: 'logged', expense: { amount: '2450.50', hasProof: true } });
    const proof = await call('get', `/expenses/${res.body.expense.id}/proof`);
    expect(proof.headers['content-type']).toContain('application/pdf');
  });

  it('holds a file with nothing to read, and still keeps the file', async () => {
    reply = answer([], false);
    const res = await upload(fixture('non-receipt.png'));
    expect(res.body).toMatchObject({
      kind: 'held',
      expense: { status: 'NEEDS_REVIEW', reviewReason: 'NOT_A_RECEIPT', hasProof: true },
    });
  });

  it('records the expense even when the file cannot be stored, and says so', async () => {
    startApp({ failUpload: true });
    reply = answer([expense({ amount: 225, merchant: 'Tiffin House' })], true);
    const res = await upload(fixture('receipt-clear.png'));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ kind: 'logged', expense: { amount: '225.00', hasProof: false } });
    expect(res.body.notice).toContain('could not be saved');

    // Nothing read and nothing stored leaves nothing to keep
    reply = 'not json';
    expect((await upload(fixture('receipt-clear.png'))).status).toBe(502);
    expect((await call('get', '/expenses')).body.total).toBe(1);
  });
});

describe('backup models', () => {
  const failing = (kind) =>
    createFakeProvider({
      name: 'main',
      handler: () => {
        throw Object.assign(new Error(kind), { kind });
      },
    });
  const working = (name) => createFakeProvider({ name });
  const image = { buffer: Buffer.from('x'), mimeType: 'application/pdf' };

  it('reads a file with a backup when the main model is overloaded, then rests the main model', async () => {
    const primary = failing('SERVER_ERROR');
    const backups = [failing('TIMEOUT'), working('third')];
    const textOnly = working('text');
    const client = createLlmClient({ primary, backups, fallback: textOnly, timeoutMs: 1000 });

    const first = await client.extract({ image });
    expect(first).toMatchObject({ ok: true, meta: { provider: 'third' } });
    const second = await client.extract({ image });
    expect(second.ok).toBe(true);
    expect(primary.calls).toBe(1);
    expect(textOnly.calls).toBe(0);
  });

  it('does not rest the main model because of one unreadable answer', async () => {
    const primary = createFakeProvider({ handler: () => 'not json' });
    const client = createLlmClient({ primary, backups: [working('second')], timeoutMs: 1000 });
    await client.extract({ image });
    await client.extract({ image });
    expect(primary.calls).toBe(2);
  });
});
