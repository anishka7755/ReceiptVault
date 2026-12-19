// Stores, reads back and deletes a synthetic photo and PDF with the real storage settings.
// Run: npm run check:storage. It prints no secret values.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import '../server/src/db/pool.js'; // loads .env
import { createStorageClient } from '../server/src/storage/storageClient.js';

const storage = createStorageClient();
for (const [file, mimeType] of [
  ['receipt-clear.png', 'image/png'],
  ['invoice.pdf', 'application/pdf'],
]) {
  let publicId;
  try {
    const buffer = fs.readFileSync(new URL(`../server/test/fixtures/receipts/${file}`, import.meta.url));
    const sha256 = createHash('sha256').update(buffer).digest('hex');
    ({ proofPublicId: publicId } = await storage.upload({ buffer, mimeType, sha256, userId: 'storage-check' }));
    const back = await storage.fetchBytes({ proofPublicId: publicId });
    if (!back.buffer.equals(buffer)) throw new Error('The file came back different.');
    console.log(`ok   ${file}: stored and read back unchanged`);
  } catch (err) {
    console.error(`FAIL ${file}: ${err.message}`);
    process.exitCode = 1;
  } finally {
    if (publicId) console.log(`     deleted: ${(await storage.destroy(publicId)).result}`);
  }
}
