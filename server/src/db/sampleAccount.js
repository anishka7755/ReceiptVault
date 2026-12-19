import { randomUUID } from 'node:crypto';
import { normalizeMerchantKey } from '../rules/merchant.js';
import { registerUser } from '../services/authService.js';
import { SAMPLE_LIMITS, buildSampleEntries } from './sampleEntries.js';

// example.com is reserved, so this address can never belong to a person.
// The password is public on purpose: the account is shared and holds made-up data only.
export const SAMPLE_EMAIL = 'sample@example.com';
export const SAMPLE_PASSWORD = 'sample-receipts';

async function removeOldAccount(pool, storageClient) {
  const proofs = await pool.query(
    `SELECT DISTINCT e.proof_public_id AS id FROM expenses e JOIN users u ON u.id = e.user_id
     WHERE u.email = $1 AND e.proof_public_id IS NOT NULL`,
    [SAMPLE_EMAIL],
  );
  for (const { id } of proofs.rows) await storageClient.destroy(id);
  await pool.query('DELETE FROM users WHERE email = $1', [SAMPLE_EMAIL]);
}

function toRow(entry, proof, categoryIds, duplicateOf) {
  return {
    id: randomUUID(),
    category_id: categoryIds.get(entry.category) ?? null,
    amount: entry.amount === null ? null : entry.amount.toFixed(2),
    merchant: entry.merchant,
    merchant_key: normalizeMerchantKey(entry.merchant),
    note: entry.note,
    expense_date: entry.date,
    expense_time: entry.time,
    source: entry.source === 'upload' && !proof ? 'text' : entry.source,
    proof_url: proof?.proofUrl ?? null,
    proof_public_id: proof?.proofPublicId ?? null,
    image_sha256: proof?.sha256 ?? null,
    status: entry.status,
    review_reason: entry.reason,
    duplicate_of: duplicateOf,
  };
}

/**
 * Makes the sample account again from nothing, with entries up to yesterday and limits.
 * `makeReceipt(entry)` returns { buffer, mimeType, sha256 }; the newest uploads get a receipt.
 */
export async function resetSampleAccount({
  pool,
  storageClient,
  makeReceipt,
  receipts = 40,
  now = new Date(),
}) {
  await removeOldAccount(pool, storageClient);
  const { user } = await registerUser({ email: SAMPLE_EMAIL, password: SAMPLE_PASSWORD });
  const categories = await pool.query('SELECT id, name FROM categories WHERE user_id = $1', [user.id]);
  const categoryIds = new Map(categories.rows.map((c) => [c.name, c.id]));

  const entries = buildSampleEntries(now);
  const withProof = entries.filter((entry) => entry.source === 'upload').slice(-receipts);
  const proofs = new Map();
  for (const entry of withProof) {
    const file = await makeReceipt(entry);
    proofs.set(entry, { ...(await storageClient.upload({ ...file, userId: user.id })), sha256: file.sha256 });
  }

  const rows = [];
  for (const entry of entries) {
    const key = normalizeMerchantKey(entry.merchant);
    const original =
      entry.status === 'DUPLICATE_FLAGGED' ? rows.findLast((row) => row.merchant_key === key) : null;
    rows.push(toRow(entry, proofs.get(entry), categoryIds, original?.id ?? null));
  }

  await pool.query(
    `WITH r AS (
       SELECT * FROM jsonb_to_recordset($2::jsonb) AS r(
         id uuid, category_id uuid, amount numeric, merchant text, merchant_key text, note text,
         expense_date date, expense_time time, source text, proof_url text, proof_public_id text,
         image_sha256 text, status text, review_reason text, duplicate_of uuid)
     ), added AS (
       INSERT INTO expenses (
         id, user_id, category_id, category_source, amount, merchant, merchant_key, note, raw_input,
         expense_date, expense_time, logged_at, source, has_proof, proof_url, proof_public_id,
         image_sha256, status, review_reason, review_reasons, duplicate_of)
       SELECT r.id, $1, r.category_id, 'model', r.amount, r.merchant, r.merchant_key, r.note, r.note,
         r.expense_date, r.expense_time,
         coalesce((r.expense_date + coalesce(r.expense_time, '12:00')) AT TIME ZONE 'Asia/Kolkata',
                  $3::timestamptz - interval '1 day'),
         r.source, r.proof_url IS NOT NULL, r.proof_url, r.proof_public_id, r.image_sha256,
         r.status, r.review_reason,
         CASE WHEN r.review_reason IS NULL THEN '{}' ELSE ARRAY[r.review_reason] END, r.duplicate_of
       FROM r RETURNING id, source, status, logged_at)
     INSERT INTO expense_events (expense_id, user_id, event, detail, created_at)
     SELECT id, $1, 'created', jsonb_build_object('source', source, 'status', status), logged_at
     FROM added`,
    [user.id, JSON.stringify(rows), now],
  );
  // Limits belong to one month, so they are set ahead too
  await pool.query(
    `INSERT INTO budgets (user_id, category_id, month, limit_amount)
     SELECT $1, c.id, (date_trunc('month', $3::timestamptz) + make_interval(months => n))::date,
            (l.value)::numeric
     FROM jsonb_each_text($2::jsonb) l
     JOIN categories c ON c.user_id = $1 AND c.name = l.key, generate_series(-3, 6) n`,
    [user.id, JSON.stringify(SAMPLE_LIMITS), now],
  );
  return { entries: rows.length, receipts: proofs.size };
}
