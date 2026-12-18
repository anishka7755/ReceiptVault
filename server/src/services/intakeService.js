import { getPool } from '../db/pool.js';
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
import { buildReply } from './replyBuilder.js';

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

async function runIntakeTransaction({
  pool,
  userId,
  note,
  source,
  loggedAt,
  evalResult,
  llmResult,
  hasProof,
  initialProofUrl,
  initialProofPublicId,
  imageSha256,
  uploadedNewProof,
  storageClient,
}) {
  const client = await pool.connect();
  let proofUrl = initialProofUrl;
  let proofPublicId = initialProofPublicId;
  let redundantPublicId = null;

  try {
    await client.query('BEGIN');
    await acquireUserLock(client, userId);

    let status = evalResult.status;
    let reviewReason = evalResult.reviewReason;
    let reviewReasons = evalResult.reviewReasons;
    let duplicateOfId = null;
    let duplicateOfObj = null;

    if (imageSha256) {
      const exactDup = await findExactProofDuplicateRow(client, {
        userId,
        imageSha256,
      });
      if (exactDup) {
        status = 'DUPLICATE_FLAGGED';
        reviewReason = 'EXACT_PROOF';
        reviewReasons = [
          'EXACT_PROOF',
          ...evalResult.reviewReasons.filter((r) => r !== 'EXACT_PROOF'),
        ];
        duplicateOfId = exactDup.id;
        duplicateOfObj = exactDup.expense;

        if (uploadedNewProof && proofPublicId && proofPublicId !== exactDup.proofPublicId) {
          redundantPublicId = proofPublicId;
        }
        proofUrl = exactDup.proofUrl ?? proofUrl;
        proofPublicId = exactDup.proofPublicId ?? proofPublicId;
      }
    }

    if (!duplicateOfId && reviewReasons.length === 0) {
      const nearDup = await findNearDuplicate(client, {
        userId,
        merchantKey: evalResult.merchantKey,
        amount: evalResult.amount != null ? evalResult.amount.toFixed(2) : null,
        expenseDate: evalResult.expenseDate,
      });

      if (nearDup) {
        status = 'DUPLICATE_FLAGGED';
        reviewReason = 'NEAR_DUPLICATE';
        reviewReasons = ['NEAR_DUPLICATE'];
        duplicateOfId = nearDup.id;
        duplicateOfObj = nearDup;
      }
    }

    const insertOutcome = await insertExpenseWithSavepoint(client, {
      userId,
      categoryId: evalResult.categoryId,
      categorySource: evalResult.categorySource,
      amountStr: evalResult.amount != null ? evalResult.amount.toFixed(2) : null,
      currency: evalResult.currency,
      merchant: evalResult.merchant,
      merchantKey: evalResult.merchantKey,
      note,
      expenseDate: evalResult.expenseDate,
      expenseTime: evalResult.expenseTime,
      loggedAt,
      source,
      hasProof,
      proofUrl,
      proofPublicId,
      imageSha256,
      status,
      reviewReason,
      reviewReasons,
      duplicateOfId,
      rawInput: note,
      extractionJson: llmResult?.data
        ? JSON.stringify({ ...llmResult.data, _meta: llmResult.meta ?? null })
        : null,
      promptVersion: llmResult?.meta?.prompt_version ?? null,
    });

    if (insertOutcome.wasSavepointFallback) {
      status = insertOutcome.status;
      reviewReasons = insertOutcome.reviewReasons;
      duplicateOfObj = insertOutcome.duplicateOfObj;
    }

    const expenseId = insertOutcome.expenseId;

    await insertExpenseEvent(client, {
      expenseId,
      userId,
      event: 'created',
      detail: {
        source,
        status,
        reviewReasons,
        hasProof,
        provider: llmResult?.meta?.provider ?? null,
        model: llmResult?.meta?.model ?? null,
      },
    });

    const rowRes = await client.query(
      `SELECT ${EXPENSE_SELECT_COLS}
       FROM expenses e
       LEFT JOIN categories c ON c.id = e.category_id AND c.user_id = e.user_id
       WHERE e.id = $1 AND e.user_id = $2`,
      [expenseId, userId],
    );

    await client.query('COMMIT');

    if (redundantPublicId && storageClient) {
      await storageClient.destroy(redundantPublicId).catch(() => {});
    }

    return {
      row: rowRes.rows[0],
      duplicateOfObj,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (uploadedNewProof && initialProofPublicId && storageClient) {
      await storageClient.destroy(initialProofPublicId).catch(() => {});
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function processTextIntake({
  userId,
  note,
  source = 'text',
  llmClient,
  loggedAt = new Date(),
}) {
  const pool = getPool();
  const { userMeta, userCategories } = await loadUserIntakeContext(pool, userId);

  const llmResult = await llmClient.extract({
    note,
    image: null,
    categories: userCategories.map((c) => c.name),
  });

  const evalResult = await applyHabits(
    pool,
    userId,
    evaluateIntakeRules({
      llmResult,
      note,
      source,
      userCategories,
      userCurrency: userMeta.currency,
      timezone: userMeta.timezone,
      loggedAt,
    }),
  );

  const { row, duplicateOfObj } = await runIntakeTransaction({
    pool,
    userId,
    note,
    source,
    loggedAt,
    evalResult,
    llmResult,
    hasProof: false,
    initialProofUrl: null,
    initialProofPublicId: null,
    imageSha256: null,
    uploadedNewProof: false,
    storageClient: null,
  });

  return buildReply({
    expense: formatExpense(row),
    duplicateOf: duplicateOfObj,
    rawExtraction: llmResult?.data ?? null,
    timezone: userMeta.timezone,
    now: loggedAt,
    usualAmount: await findUsualAmountFor(pool, userId, row),
  });
}

export async function processImageIntake({
  userId,
  image,
  note = null,
  llmClient,
  storageClient,
  loggedAt = new Date(),
}) {
  const pool = getPool();
  const { userMeta, userCategories } = await loadUserIntakeContext(pool, userId);

  // Pre-hash check before uploading to skip needless uploads
  const preExisting = await findExactProofDuplicateRow(pool, {
    userId,
    imageSha256: image.sha256,
  });

  let proofUrl = null;
  let proofPublicId = null;
  let uploadedNewProof = false;

  if (preExisting && preExisting.proofUrl) {
    proofUrl = preExisting.proofUrl;
    proofPublicId = preExisting.proofPublicId;
  } else {
    const uploaded = await storageClient.upload({
      buffer: image.buffer,
      mimeType: image.mimeType,
      sha256: image.sha256,
      userId,
    });
    proofUrl = uploaded.proofUrl;
    proofPublicId = uploaded.proofPublicId;
    uploadedNewProof = true;
  }

  let llmResult;
  try {
    llmResult = await llmClient.extract({
      note,
      image: { buffer: image.buffer, mimeType: image.mimeType },
      categories: userCategories.map((c) => c.name),
    });
  } catch {
    llmResult = {
      ok: false,
      errorCode: 'AI_UNAVAILABLE',
      data: null,
      meta: { provider: null, model: null, prompt_version: null, latency_ms: 0 },
    };
  }

  const evalResult = await applyHabits(
    pool,
    userId,
    evaluateIntakeRules({
      llmResult,
      note,
      source: 'upload',
      userCategories,
      userCurrency: userMeta.currency,
      timezone: userMeta.timezone,
      loggedAt,
    }),
  );

  const { row, duplicateOfObj } = await runIntakeTransaction({
    pool,
    userId,
    note,
    source: 'upload',
    loggedAt,
    evalResult,
    llmResult,
    hasProof: true,
    initialProofUrl: proofUrl,
    initialProofPublicId: proofPublicId,
    imageSha256: image.sha256,
    uploadedNewProof,
    storageClient,
  });

  return buildReply({
    expense: formatExpense(row),
    duplicateOf: duplicateOfObj,
    rawExtraction: llmResult?.data ?? null,
    timezone: userMeta.timezone,
    now: loggedAt,
    usualAmount: await findUsualAmountFor(pool, userId, row),
  });
}
