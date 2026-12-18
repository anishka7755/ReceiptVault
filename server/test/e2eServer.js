// Started by tests/real_api.spec.js: the real server on the test database, with fake AI and storage.
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { createFakeProvider, makeFakeExtraction } from '../src/llm/fakeLlm.js';
import { createLlmClient } from '../src/llm/llmClient.js';
import { createFakeStorage } from '../src/storage/fakeStorage.js';

if (process.env.NODE_ENV !== 'test') throw new Error('Run this with NODE_ENV=test only.');

const READINGS = {
  'paid 450 at Tiffin House today': { amount: 450, merchant: 'Tiffin House' },
  'paid the power bill today': { amount: null, merchant: 'Bright Power', category_suggestion: null },
  'bought a book for 300': { amount: 300, merchant: 'Metro Books', date_text: null },
};

await runMigrations();
const provider = createFakeProvider({
  handler: ({ userMessage }) => {
    const note = Object.keys(READINGS).find((known) => userMessage.includes(known));
    return JSON.stringify(makeFakeExtraction(READINGS[note]));
  },
});
const app = createApp({
  llmClient: createLlmClient({ primary: provider, fallback: provider, timeoutMs: 2000 }),
  storageClient: createFakeStorage(),
  disableRateLimit: true,
});
const server = app.listen(0, '127.0.0.1', () => console.log(`PORT=${server.address().port}`));
