import { getPool } from '../db/pool.js';
import { runInUserQueue } from './userQueue.js';
import { AppError } from '../middleware/errors.js';
import { pickNotePart } from '../rules/note.js';
import { evaluateIntakeRules } from '../rules/status.js';
import {
  findExactProofDuplicateRow,
  findNearDuplicate,
  insertExpenseWithSavepoint,
} from './duplicates.js';
import {
  EXPENSE_SELECT_COLS,
  acquireUserLock,
  formatExpense,
  insertExpenseEvent,
} from './expenseModel.js';
import { findRememberedCategory, findUsualAmounts } from './habitService.js';
import { buildMultiReply, buildReply } from './replyBuilder.js';

// Habit help is optional: if a lookup fails, the entry is still saved without it.

/** When the model gave no usable category, fall back to the user's own past choice. */
async function applyHabits(pool, userId, evalResult) {
  if (evalResult.categoryId) return evalResult;
  const categoryId = await findRememberedCategory(pool, userId, evalResult.merchantKey).catch(
    () => null,
  );
  return categoryId ? { ...evalResult, categoryId, categorySource: 'habit' } : evalResult;
}

/** Only looked up when the reply may ask for the amount. */
async function findUsualAmountFor(pool, userId, row) {
  if (!row.review_reasons?.includes('MISSING_AMOUNT')) return null;
  const usual = await findUsualAmounts(pool, userId, [row.merchant_key]).catch(() => null);
  return usual?.get(row.merchant_key) ?? null;
}

async function loadUserIntakeContext(pool, userId) {
  const [userRes, catRes] = await Promise.all([
    pool.query(`SELECT timezone, currency FROM users WHERE id = $1`, [userId]),
    pool.query(
      `SELECT id, name, color FROM categories WHERE user_id = $1 ORDER BY created_at ASC`,
      [userId],
    ),
  ]);
  const userMeta = userRes.rows[0] || { timezone: 'Asia/Kolkata', currency: 'INR' };
  return { userMeta, userCategories: catRes.rows };
}

const NOTHING_FOUND = {
  source_text: null,
  amount: null,
  currency: null,
  merchant: null,
  category_suggestion: null,
  date_text: null,
  time_hint: null,
  payment_method: null,
  confidence: { amount: null, merchant: null, date: null },
};

/** One evaluated entry per expense the model found. Finding nothing still gives one entry. */
async function evaluateAll({ pool, userId, llmResult, note, source, context, loggedAt }) {
  const { userMeta, userCategories } = context;
  const found = llmResult.ok ? llmResult.data.expenses : [];
  const parts = found.length > 0 ? found : [NOTHING_FOUND];

  return Promise.all(
    parts.map(async (part) => {
      const data = llmResult.ok
        ? { ...part, is_receipt_like: llmResult.data.is_receipt_like }
        : null;
      const evalResult = evaluateIntakeRules({
        llmResult: { ...llmResult, data },
        note,
        source,
        userCategories,
        userCurrency: userMeta.currency,
        timezone: userMeta.timezone,
        loggedAt,
      });
      return {
        data,
        evalResult: await applyHabits(pool, userId, evalResult),
        note: parts.length > 1 ? pickNotePart(note, part.source_text) : note,
      };
    }),
  );
}

/** Flags an entry that repeats an earlier file or a very similar expense. */
async function checkDuplicate(client, { userId, evalResult, exactDup }) {
  const { status, reviewReason, reviewReasons } = evalResult;
  if (exactDup) {
    return {
      status: 'DUPLICATE_FLAGGED',
      reviewReason: 'EXACT_PROOF',
      reviewReasons: ['EXACT_PROOF', ...reviewReasons.filter((r) => r !== 'EXACT_PROOF')],
      duplicateOf: exactDup.expense,
    };
  }
  const nearDup =
    reviewReasons.length === 0 &&
    (await findNearDuplicate(client, {
      userId,
      merchantKey: evalResult.merchantKey,
      amount: evalResult.amount != null ? evalResult.amount.toFixed(2) : null,
      expenseDate: evalResult.expenseDate,
    }));
  if (!nearDup) return { status, reviewReason, reviewReasons, duplicateOf: null };
  return {
    status: 'DUPLICATE_FLAGGED',
    reviewReason: 'NEAR_DUPLICATE',
    reviewReasons: ['NEAR_DUPLICATE'],
    duplicateOf: nearDup,
  };
}

async function saveEntry(client, { intake, entry, proof, exactDup, isFirst }) {
  const { userId, note, source, loggedAt, llmResult } = intake;
  const { evalResult, data } = entry;
  const checked = await checkDuplicate(client, { userId, evalResult, exactDup });

  // Each of several entries keeps its own words; the whole message stays in the extraction
  const meta = entry.note === note ? llmResult.meta : { ...llmResult.meta, full_note: note };
  const outcome = await insertExpenseWithSavepoint(client, {
    userId,
    categoryId: evalResult.categoryId,
    categorySource: evalResult.categorySource,
    amountStr: evalResult.amount != null ? evalResult.amount.toFixed(2) : null,
    currency: evalResult.currency,
    merchant: evalResult.merchant,
    merchantKey: evalResult.merchantKey,
    note: entry.note,
    expenseDate: evalResult.expenseDate,
    expenseTime: evalResult.expenseTime,
    loggedAt,
    source,
    hasProof: Boolean(proof),
    proofUrl: proof?.url ?? null,
    proofPublicId: proof?.publicId ?? null,
    imageSha256: proof?.sha256 ?? null,
    // Payments on one file share it on purpose, so only the first holds the unique hash
    dupOverride: Boolean(proof) && !isFirst,
    status: checked.status,
    reviewReason: checked.reviewReason,
    reviewReasons: checked.reviewReasons,
    duplicateOfId: checked.duplicateOf?.id ?? null,
    rawInput: entry.note,
    extractionJson: data ? JSON.stringify({ ...data, _meta: meta ?? null }) : null,
    promptVersion: llmResult.meta?.prompt_version ?? null,
  });

  await insertExpenseEvent(client, {
    expenseId: outcome.expenseId,
    userId,
    event: 'created',
    detail: {
      source,
      status: outcome.status,
      reviewReasons: outcome.reviewReasons,
      hasProof: Boolean(proof),
      provider: llmResult.meta?.provider ?? null,
      model: llmResult.meta?.model ?? null,
    },
  });
  const res = await client.query(
    `SELECT ${EXPENSE_SELECT_COLS}
     FROM expenses e
     LEFT JOIN categories c ON c.id = e.category_id AND c.user_id = e.user_id
     WHERE e.id = $1 AND e.user_id = $2`,
    [outcome.expenseId, userId],
  );
  return { row: res.rows[0], data, duplicateOf: outcome.duplicateOfObj ?? checked.duplicateOf };
}

/** Saves every entry of one message together, so a failure never leaves half of them. */
async function saveEntries({ pool, storageClient, intake, entries, proof, uploadedNew }) {
  const { userId } = intake;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await acquireUserLock(client, userId);

    const exactDup = proof
      ? await findExactProofDuplicateRow(client, { userId, imageSha256: proof.sha256 })
      : null;
    const keptProof = exactDup?.proofPublicId
      ? { ...proof, url: exactDup.proofUrl, publicId: exactDup.proofPublicId }
      : proof;

    // A file seen before is one question to answer, however many payments it shows
    const toSave = exactDup ? entries.slice(0, 1) : entries;
    const saved = [];
    for (const entry of toSave) {
      const isFirst = saved.length === 0;
      saved.push(await saveEntry(client, { intake, entry, proof: keptProof, exactDup, isFirst }));
    }
    await client.query('COMMIT');

    if (uploadedNew && keptProof.publicId !== proof.publicId) {
      await storageClient.destroy(proof.publicId).catch(() => {});
    }
    return saved;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (uploadedNew) await storageClient.destroy(proof.publicId).catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function buildReplies({ pool, intake, context, saved }) {
  const replies = await Promise.all(
    saved.map(async ({ row, duplicateOf, data }) =>
      buildReply({
        expense: formatExpense(row),
        duplicateOf,
        rawExtraction: data,
        timezone: context.userMeta.timezone,
        now: intake.loggedAt,
        usualAmount: await findUsualAmountFor(pool, intake.userId, row),
      }),
    ),
  );
  return replies.length === 1 ? replies[0] : buildMultiReply(replies);
}

export async function processTextIntake({
  userId,
  note,
  source = 'text',
  llmClient,
  loggedAt = new Date(),
}) {
  const pool = getPool();
  const context = await loadUserIntakeContext(pool, userId);
  const llmResult = await llmClient.extract({
    note,
    image: null,
    categories: context.userCategories.map((c) => c.name),
  });
  const intake = { userId, note, source, loggedAt, llmResult };
  const entries = await evaluateAll({ pool, context, ...intake });
  const saved = await runInUserQueue(userId, () =>
    saveEntries({ pool, intake, entries, proof: null, uploadedNew: false }),
  );
  return buildReplies({ pool, intake, context, saved });
}

/** Keeps the file, or returns no proof if storage is down. */
async function storeProof({ pool, userId, image, storageClient }) {
  const { sha256 } = image;
  // The hash is checked before uploading, to skip needless uploads
  const existing = await findExactProofDuplicateRow(pool, { userId, imageSha256: sha256 });
  if (existing?.proofUrl) {
    return {
      proof: { url: existing.proofUrl, publicId: existing.proofPublicId, sha256 },
      uploadedNew: false,
    };
  }
  try {
    const { buffer, mimeType } = image;
    const uploaded = await storageClient.upload({ buffer, mimeType, sha256, userId });
    return {
      proof: { url: uploaded.proofUrl, publicId: uploaded.proofPublicId, sha256 },
      uploadedNew: true,
    };
  } catch {
    return { proof: null, uploadedNew: false };
  }
}

const READ_FAILED = {
  ok: false,
  reason: 'AI_UNAVAILABLE',
  data: null,
  meta: { provider: null, model: null, prompt_version: null, latency_ms: 0 },
};
const PROOF_NOT_SAVED = 'The receipt file itself could not be saved. You can attach it later from All expenses.';

/** `image` is a photo or a PDF. */
export async function processImageIntake({
  userId,
  image,
  note = null,
  llmClient,
  storageClient,
  loggedAt = new Date(),
}) {
  const pool = getPool();
  const context = await loadUserIntakeContext(pool, userId);

  // Saving and reading do not depend on each other, so they run together
  const [{ proof, uploadedNew }, llmResult] = await Promise.all([
    storeProof({ pool, userId, image, storageClient }),
    llmClient
      .extract({
        note,
        image: { buffer: image.buffer, mimeType: image.mimeType },
        categories: context.userCategories.map((c) => c.name),
      })
      .catch(() => READ_FAILED),
  ]);
  if (!proof && !llmResult.data?.expenses.length) {
    // Neither the file nor any details: there is nothing to save, so ask for another try
    throw new AppError(502, 'UPLOAD_FAILED', 'Could not upload the receipt. Please try again.');
  }

  const intake = { userId, note, source: 'upload', loggedAt, llmResult };
  const entries = await evaluateAll({ pool, context, ...intake });
  const saved = await runInUserQueue(userId, () =>
    saveEntries({ pool, storageClient, intake, entries, proof, uploadedNew }),
  );
  const reply = await buildReplies({ pool, intake, context, saved });
  return proof ? reply : { ...reply, notice: PROOF_NOT_SAVED };
}
