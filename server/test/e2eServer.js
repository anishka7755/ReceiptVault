// Started by tests/real_api.spec.js: the real server on the test database, with fake AI and storage.
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { createFakeProvider, makeFakeExtraction } from '../src/llm/fakeLlm.js';
import { createLlmClient } from '../src/llm/llmClient.js';
import { createFakeStorage } from '../src/storage/fakeStorage.js';

if (process.env.NODE_ENV !== 'test') throw new Error('Run this with NODE_ENV=test only.');

const READINGS = {
  'chai 20 samosa 30 and auto 80': [
    { amount: 20, merchant: 'chai', date_text: null, source_text: 'chai 20' },
    { amount: 30, merchant: 'samosa', date_text: null, source_text: 'samosa 30' },
    { amount: 80, merchant: 'auto', date_text: null, source_text: 'auto 80' },
  ],
  'paid 450 at Tiffin House today': { amount: 450, merchant: 'Tiffin House' },
  'paid the power bill today': { amount: null, merchant: 'Bright Power', category_suggestion: null },
  'bought a book for 300': { amount: 300, merchant: 'Metro Books', date_text: null },
};

const FROM_FILE = [{ amount: 225, merchant: 'Lake Cafe', date_text: 'today' }];

await runMigrations();
const provider = createFakeProvider({
  handler: ({ userMessage, image }) => {
    const note = Object.keys(READINGS).find((known) => userMessage.includes(known));
    const readings = image ? FROM_FILE : [READINGS[note]].flat();
    const expenses = readings.map((reading) => {
      const expense = { source_text: null, ...makeFakeExtraction(reading) };
      delete expense.is_receipt_like; // belongs to the whole answer, not to one expense
      return expense;
    });
    return JSON.stringify({ expenses, is_receipt_like: image ? true : null });
  },
});
const app = createApp({
  llmClient: createLlmClient({ primary: provider, fallback: provider, timeoutMs: 2000 }),
  storageClient: createFakeStorage(),
  disableRateLimit: true,
});
const server = app.listen(Number(process.env.E2E_PORT) || 0, '127.0.0.1', () => console.log(`PORT=${server.address().port}`));
// The test reuses connections. Node's default closes an idle one after 5 seconds, mid-request
server.keepAliveTimeout = 120000;
