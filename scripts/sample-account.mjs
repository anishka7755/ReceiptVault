// Makes the shared sample account again, with fresh made-up data, in DATABASE_URL.
// Usage: npm run sample. Run it again whenever visitors have changed the data.
// It only ever touches the sample address, never another account.
import { chromium } from '@playwright/test';
import { runMigrations } from '../server/src/db/migrate.js';
import { closePool, getPool } from '../server/src/db/pool.js';
import { SAMPLE_EMAIL, SAMPLE_PASSWORD, resetSampleAccount } from '../server/src/db/sampleAccount.js';
import { createStorageClient } from '../server/src/storage/storageClient.js';
import { drawReceipt } from './receiptImage.mjs';

const browser = await chromium.launch(process.platform === 'win32' ? { channel: 'chrome' } : {});
try {
  const page = await browser.newPage({ viewport: { width: 392, height: 100 }, deviceScaleFactor: 2 });
  const pool = getPool();
  await runMigrations(pool);
  const added = await resetSampleAccount({
    pool,
    storageClient: createStorageClient(),
    makeReceipt: (entry) => drawReceipt(page, entry),
  });
  console.log(`Added ${added.entries} entries and ${added.receipts} receipts.`);
  console.log(`Sign in with ${SAMPLE_EMAIL} and ${SAMPLE_PASSWORD}`);
} catch (err) {
  console.error('Sample account failed:', err.message);
  process.exitCode = 1;
} finally {
  await browser.close();
  await closePool();
}
