import { getPool } from '../db/pool.js';
import { AppError } from '../middleware/errors.js';
import { isInvalidAmount } from '../rules/amount.js';
import { getZonedParts, resolveDate } from '../rules/date.js';
import { normalizeMerchantKey } from '../rules/merchant.js';
import { findExactProofDuplicateRow, findNearDuplicate } from './duplicates.js';
import {
  EXPENSE_SELECT_COLS,
  acquireUserLock,
  formatExpense,
  insertExpenseEvent,
} from './expenseModel.js';
import { findUsualAmounts } from './habitService.js';
import { buildReply } from './replyBuilder.js';

export {
  EXPENSE_SELECT_COLS,
  acquireUserLock,
  findNearDuplicate,
  formatExpense,
  insertExpenseEvent,
};

async function fetchExpenseRow(client, userId, expenseId) {
  const res = await client.query(
    `SELECT ${EXPENSE_SELECT_COLS}, e.extraction
     FROM expenses e
     LEFT JOIN categories c ON c.id = e.category_id AND c.user_id = e.user_id
     WHERE e.id = $1 AND e.user_id = $2`,
    [expenseId, userId],
  );
  return res.rows[0] || null;
}

async function fetchUserMeta(client, userId) {
  const res = await client.query(
    `SELECT timezone, currency FROM users WHERE id = $1`,
    [userId],
  );
  return res.rows[0] || { timezone: 'Asia/Kolkata', currency: 'INR' };
}

async function assertCategoryOwned(client, userId, categoryId) {
  if (categoryId == null) return null;
  const res = await client.query(
    `SELECT id, name, color FROM categories WHERE id = $1 AND user_id = $2`,
    [categoryId, userId],
  );
  if (res.rowCount === 0) {
    throw new AppError(400, 'VALIDATION', 'Category not found.', {
      categoryId: 'Category not found.',
    });
  }
  return res.rows[0];
}

function parseUserAmountInput(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/[₹,\s]/g, '').toLowerCase();
  if (!cleaned) return null;

  const match = cleaned.match(/^(-?\d+(?:\.\d+)?)(k)?$/);
  if (!match) return null;
  const num = Number(match[1]) * (match[2] ? 1000 : 1);
  return Number.isFinite(num) ? num : null;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function addDaysYmd(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function subtractYearsYmd(ymd, years) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y - years, m - 1, d));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function validateDirectDate(ymd, { timezone = 'Asia/Kolkata', allowOld = false } = {}) {
  if (typeof ymd !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
    return { ok: false, reason: 'MISSING_DATE' };
  }
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) {
    return { ok: false, reason: 'MISSING_DATE' };
  }
  const ref = getZonedParts(new Date(), timezone);
  const todayYmd = `${ref.year}-${pad2(ref.month)}-${pad2(ref.day)}`;
  const maxFuture = addDaysYmd(todayYmd, 1);
  const minPast = subtractYearsYmd(todayYmd, 5);

  if (ymd > maxFuture) {
    return { ok: false, reason: 'SUSPICIOUS_DATE' };
  }
  if (!allowOld && ymd < minPast) {
    return { ok: false, reason: 'SUSPICIOUS_DATE' };
  }
  return { ok: true, expenseDate: ymd };
}

function resolveUserDateInput(value, { loggedAt, timezone, allowOld = false } = {}) {
  const str = String(value ?? '').trim();
  if (!str) return { ok: false, reason: 'MISSING_DATE' };

  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return validateDirectDate(str, { timezone, allowOld });
  }

  const res = resolveDate({
    dateText: str,
    note: str,
    source: 'text',
    loggedAt,
    timezone,
  });
  if (res.reason) {
    if (allowOld && res.reason === 'SUSPICIOUS_DATE' && res.expenseDate) {
      return validateDirectDate(res.expenseDate, { timezone, allowOld: true });
    }
    return { ok: false, reason: res.reason };
  }
  return { ok: true, expenseDate: res.expenseDate };
}

function clearAiReasonsIfCoreValid(reasons, amount, expenseDate) {
  if (amount != null && expenseDate != null) {
    return reasons.filter((r) => r !== 'AI_UNAVAILABLE' && r !== 'INVALID_OUTPUT');
  }
  return reasons;
}

/** An amount the review card can offer: the one that was read, or the usual one. */
function suggestAmount(row, usual) {
  if (row.amount != null) return null;
  const reasons = row.review_reasons ?? [];
  const read = Number(row.extraction?.amount);
  if (reasons.includes('UNGROUNDED_AMOUNT') && read > 0) {
    return { value: read.toFixed(2), from: 'read' };
  }
  const usualAmount = reasons.includes('MISSING_AMOUNT') && usual.get(row.merchant_key);
  return usualAmount ? { value: usualAmount, from: 'usual' } : null;
}

export async function listReviewExpenses(userId) {
  const pool = getPool();
  const res = await pool.query(
    `SELECT ${EXPENSE_SELECT_COLS}, e.extraction
     FROM expenses e
     LEFT JOIN categories c ON c.id = e.category_id AND c.user_id = e.user_id
     WHERE e.user_id = $1 AND e.status <> 'LOGGED'
     ORDER BY e.logged_at DESC`,
    [userId],
  );
  const earlierIds = res.rows.map((row) => row.duplicate_of).filter(Boolean);
  const [usual, earlier] = await Promise.all([
    findUsualAmounts(pool, userId, res.rows.map((row) => row.merchant_key)),
    pool.query(
      `SELECT ${EXPENSE_SELECT_COLS}
       FROM expenses e
       LEFT JOIN categories c ON c.id = e.category_id AND c.user_id = e.user_id
       WHERE e.user_id = $1 AND e.id = ANY($2::uuid[])`,
      [userId, earlierIds],
    ),
  ]);
  const earlierById = new Map(earlier.rows.map((row) => [row.id, formatExpense(row)]));
  const items = res.rows.map((row) => ({
    ...formatExpense(row),
    earlier: earlierById.get(row.duplicate_of) ?? null,
    suggestedAmount: suggestAmount(row, usual),
  }));
  return { items, count: items.length };
}

export async function getExpense(userId, expenseId) {
  const pool = getPool();
  const row = await fetchExpenseRow(pool, userId, expenseId);
  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Expense not found.');
  }

  const eventsRes = await pool.query(
    `SELECT id, event, detail, created_at
     FROM expense_events
     WHERE expense_id = $1 AND user_id = $2
     ORDER BY created_at ASC, id ASC`,
    [expenseId, userId],
  );

  let duplicateOf = null;
  if (row.duplicate_of) {
    const dupRow = await fetchExpenseRow(pool, userId, row.duplicate_of);
    duplicateOf = formatExpense(dupRow);
  }

  return {
    expense: formatExpense(row),
    events: eventsRes.rows.map((ev) => ({
      id: ev.id,
      event: ev.event,
      detail: ev.detail ?? null,
      createdAt: ev.created_at,
    })),
    duplicateOf,
  };
}

export async function editExpense(userId, expenseId, patch) {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    await acquireUserLock(client, userId);

    const existing = await fetchExpenseRow(client, userId, expenseId);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Expense not found.');
    }

    const userMeta = await fetchUserMeta(client, userId);
    const maxAmount = Number(process.env.MAX_AMOUNT || 1000000);

    let nextAmount = existing.amount !== null ? Number(existing.amount) : null;
    let nextMerchant = existing.merchant;
    let nextMerchantKey = existing.merchant_key;
    let nextCategoryId = existing.category_id;
    let nextCategorySource = existing.category_source;
    let nextExpenseDate = existing.expense_date;
    let nextExpenseTime = existing.expense_time;
    let nextNote = existing.note;

    let reasons = Array.isArray(existing.review_reasons) ? [...existing.review_reasons] : [];

    if (patch.amount !== undefined) {
      if (patch.amount === null) {
        if (existing.status === 'LOGGED') {
          throw new AppError(400, 'VALIDATION', 'Amount is required for a logged expense.', {
            amount: 'Amount is required.',
          });
        }
        nextAmount = null;
        reasons = reasons.filter(
          (r) => r !== 'INVALID_AMOUNT' && r !== 'UNGROUNDED_AMOUNT' && r !== 'CURRENCY_MISMATCH',
        );
        if (!reasons.includes('MISSING_AMOUNT')) reasons.push('MISSING_AMOUNT');
      } else {
        const parsed = parseUserAmountInput(patch.amount);
        if (parsed == null || isInvalidAmount(parsed, maxAmount)) {
          throw new AppError(
            400,
            'VALIDATION',
            'An amount must be above zero and within the limit.',
            { amount: 'An amount must be above zero and within the limit.' },
          );
        }
        nextAmount = parsed;
        reasons = reasons.filter(
          (r) =>
            r !== 'MISSING_AMOUNT' &&
            r !== 'INVALID_AMOUNT' &&
            r !== 'UNGROUNDED_AMOUNT' &&
            r !== 'CURRENCY_MISMATCH',
        );
      }
    }

    if (patch.expenseDate !== undefined) {
      if (patch.expenseDate === null) {
        if (existing.status === 'LOGGED') {
          throw new AppError(400, 'VALIDATION', 'Date is required for a logged expense.', {
            expenseDate: 'Date is required.',
          });
        }
        nextExpenseDate = null;
        reasons = reasons.filter((r) => r !== 'SUSPICIOUS_DATE');
        if (!reasons.includes('MISSING_DATE')) reasons.push('MISSING_DATE');
      } else {
        const dateRes = validateDirectDate(patch.expenseDate, {
          timezone: userMeta.timezone,
          allowOld: false,
        });
        if (!dateRes.ok) {
          const msg =
            dateRes.reason === 'SUSPICIOUS_DATE'
              ? 'That date looks wrong.'
              : 'Please enter a valid date (YYYY-MM-DD).';
          throw new AppError(400, 'VALIDATION', msg, { expenseDate: msg });
        }
        nextExpenseDate = dateRes.expenseDate;
        reasons = reasons.filter((r) => r !== 'MISSING_DATE' && r !== 'SUSPICIOUS_DATE');
      }
    }

    if (patch.expenseTime !== undefined) {
      nextExpenseTime = patch.expenseTime;
    }

    if (patch.merchant !== undefined) {
      nextMerchant = patch.merchant ? patch.merchant.trim() : null;
      nextMerchantKey = normalizeMerchantKey(nextMerchant);
    }

    if (patch.categoryId !== undefined) {
      if (patch.categoryId === null) {
        nextCategoryId = null;
        nextCategorySource = null;
      } else {
        await assertCategoryOwned(client, userId, patch.categoryId);
        nextCategoryId = patch.categoryId;
        nextCategorySource = 'user';
      }
    }

    if (patch.note !== undefined) {
      nextNote = patch.note ? patch.note.trim() : null;
    }

    reasons = clearAiReasonsIfCoreValid(reasons, nextAmount, nextExpenseDate);

    let nextStatus = existing.status;
    let nextDuplicateOf = existing.duplicate_of;

    if (existing.status === 'DUPLICATE_FLAGGED') {
      // Keep DUPLICATE_FLAGGED until keep_both or discard
      nextStatus = 'DUPLICATE_FLAGGED';
    } else if (existing.status === 'LOGGED') {
      // Editing an already LOGGED row validates fields but does not run near-duplicate check
      nextStatus = 'LOGGED';
      reasons = [];
    } else if (reasons.length === 0 && nextAmount != null && nextExpenseDate != null) {
      const nearDup = await findNearDuplicate(client, {
        userId,
        excludeId: expenseId,
        merchantKey: nextMerchantKey,
        amount: nextAmount.toFixed(2),
        expenseDate: nextExpenseDate,
      });
      nextStatus = nearDup ? 'DUPLICATE_FLAGGED' : 'LOGGED';
      nextDuplicateOf = nearDup?.id ?? null;
      reasons = nearDup ? ['NEAR_DUPLICATE'] : [];
    } else {
      nextStatus = 'NEEDS_REVIEW';
    }

    const nextReviewReason = reasons[0] ?? null;

    await client.query(
      `UPDATE expenses
       SET amount = $1,
           merchant = $2,
           merchant_key = $3,
           category_id = $4,
           category_source = $5,
           expense_date = $6,
           expense_time = $7,
           note = $8,
           status = $9,
           review_reason = $10,
           review_reasons = $11,
           duplicate_of = $12,
           updated_at = now()
       WHERE id = $13 AND user_id = $14`,
      [
        nextAmount != null ? nextAmount.toFixed(2) : null,
        nextMerchant,
        nextMerchantKey,
        nextCategoryId,
        nextCategorySource,
        nextExpenseDate,
        nextExpenseTime,
        nextNote,
        nextStatus,
        nextReviewReason,
        reasons,
        nextDuplicateOf,
        expenseId,
        userId,
      ],
    );

    await insertExpenseEvent(client, {
      expenseId,
      userId,
      event: 'edited',
      detail: { fields: Object.keys(patch) },
    });

    const updatedRow = await fetchExpenseRow(client, userId, expenseId);
    await client.query('COMMIT');

    return { expense: formatExpense(updatedRow) };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function answerExpense(userId, expenseId, { field, value }) {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    await acquireUserLock(client, userId);

    const existing = await fetchExpenseRow(client, userId, expenseId);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Expense not found.');
    }

    const userMeta = await fetchUserMeta(client, userId);
    const maxAmount = Number(process.env.MAX_AMOUNT || 1000000);
    const strVal = String(value ?? '').trim();

    if (strVal.toLowerCase() === 'later') {
      await insertExpenseEvent(client, {
        expenseId,
        userId,
        event: 'deferred',
        detail: { field },
      });
      await client.query('COMMIT');
      return buildReply({
        expense: formatExpense(existing),
        rawExtraction: existing.extraction,
        timezone: userMeta.timezone,
        overrideHeldMessage: 'Saved in Review.',
      });
    }

    let nextAmount = existing.amount !== null ? Number(existing.amount) : null;
    let nextExpenseDate = existing.expense_date;
    let reasons = Array.isArray(existing.review_reasons) ? [...existing.review_reasons] : [];
    let unreadableMessage = null;

    if (field === 'amount' || field === 'confirm_amount') {
      const parsed = parseUserAmountInput(strVal);
      if (parsed == null) {
        unreadableMessage = 'I could not read that amount. Saved in Review.';
      } else if (isInvalidAmount(parsed, maxAmount)) {
        nextAmount = null;
        reasons = reasons.filter((r) => r !== 'MISSING_AMOUNT' && r !== 'UNGROUNDED_AMOUNT');
        if (!reasons.includes('INVALID_AMOUNT')) reasons.unshift('INVALID_AMOUNT');
      } else {
        nextAmount = parsed;
        reasons = reasons.filter(
          (r) =>
            r !== 'MISSING_AMOUNT' &&
            r !== 'UNGROUNDED_AMOUNT' &&
            r !== 'INVALID_AMOUNT' &&
            r !== 'CURRENCY_MISMATCH',
        );
      }
    } else if (field === 'date') {
      const dateRes = resolveUserDateInput(strVal, {
        loggedAt: existing.logged_at,
        timezone: userMeta.timezone,
        allowOld: false,
      });
      if (!dateRes.ok) {
        if (dateRes.reason === 'SUSPICIOUS_DATE') {
          nextExpenseDate = null;
          reasons = reasons.filter((r) => r !== 'MISSING_DATE');
          if (!reasons.includes('SUSPICIOUS_DATE')) reasons.push('SUSPICIOUS_DATE');
        } else {
          unreadableMessage = 'I could not read that date. Saved in Review.';
        }
      } else {
        nextExpenseDate = dateRes.expenseDate;
        reasons = reasons.filter((r) => r !== 'MISSING_DATE' && r !== 'SUSPICIOUS_DATE');
      }
    }

    if (unreadableMessage) {
      await insertExpenseEvent(client, {
        expenseId,
        userId,
        event: 'answer_unreadable',
        detail: { field, value: strVal },
      });
      await client.query('COMMIT');
      return buildReply({
        expense: formatExpense(existing),
        rawExtraction: existing.extraction,
        timezone: userMeta.timezone,
        overrideHeldMessage: unreadableMessage,
      });
    }

    reasons = clearAiReasonsIfCoreValid(reasons, nextAmount, nextExpenseDate);

    let nextStatus = existing.status;
    let nextDuplicateOf = existing.duplicate_of;
    let duplicateOfObj = null;

    if (existing.status === 'DUPLICATE_FLAGGED') {
      nextStatus = 'DUPLICATE_FLAGGED';
      if (existing.duplicate_of) {
        duplicateOfObj = formatExpense(await fetchExpenseRow(client, userId, existing.duplicate_of));
      }
    } else if (reasons.length === 0 && nextAmount != null && nextExpenseDate != null) {
      const nearDup = await findNearDuplicate(client, {
        userId,
        excludeId: expenseId,
        merchantKey: existing.merchant_key,
        amount: nextAmount.toFixed(2),
        expenseDate: nextExpenseDate,
      });
      if (nearDup) {
        nextStatus = 'DUPLICATE_FLAGGED';
        nextDuplicateOf = nearDup.id;
        duplicateOfObj = nearDup;
        reasons = ['NEAR_DUPLICATE'];
      } else {
        nextStatus = 'LOGGED';
        nextDuplicateOf = null;
      }
    } else {
      nextStatus = 'NEEDS_REVIEW';
      nextDuplicateOf = null;
    }

    const nextReviewReason = reasons[0] ?? null;

    await client.query(
      `UPDATE expenses
       SET amount = $1,
           expense_date = $2,
           status = $3,
           review_reason = $4,
           review_reasons = $5,
           duplicate_of = $6,
           updated_at = now()
       WHERE id = $7 AND user_id = $8`,
      [
        nextAmount != null ? nextAmount.toFixed(2) : null,
        nextExpenseDate,
        nextStatus,
        nextReviewReason,
        reasons,
        nextDuplicateOf,
        expenseId,
        userId,
      ],
    );

    await insertExpenseEvent(client, {
      expenseId,
      userId,
      event: 'answered',
      detail: { field, value: strVal },
    });

    const updatedRow = await fetchExpenseRow(client, userId, expenseId);
    await client.query('COMMIT');

    return buildReply({
      expense: formatExpense(updatedRow),
      duplicateOf: duplicateOfObj,
      rawExtraction: existing.extraction,
      timezone: userMeta.timezone,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * "Same payment, keep this one": the earlier entry goes, and whatever only it had (its receipt,
 * its category) moves here, so nothing the user saved is lost.
 * Returns the id of a photo that nothing uses any more, or null.
 */
async function replaceEarlier(client, userId, existing, { timezone, confirmReceipt }) {
  if (existing.status !== 'DUPLICATE_FLAGGED' || !existing.duplicate_of) {
    throw new AppError(409, 'CONFLICT', 'The earlier entry is already gone. Keep this one instead.');
  }
  const date = validateDirectDate(existing.expense_date, { timezone });
  if (existing.amount == null || !date.ok) {
    throw new AppError(400, 'VALIDATION', 'Add the amount and date first.');
  }
  // Other duplicates of the earlier entry now belong to this one
  await client.query(
    'UPDATE expenses SET duplicate_of = $3 WHERE user_id = $1 AND duplicate_of = $2 AND id <> $3',
    [userId, existing.duplicate_of, existing.id],
  );
  const removed = await client.query(
    `DELETE FROM expenses WHERE id = $1 AND user_id = $2
     RETURNING category_id, category_source, has_proof, proof_url, proof_public_id, image_sha256`,
    [existing.duplicate_of, userId],
  );
  const earlier = removed.rows[0];
  const moveProof = earlier.has_proof && !existing.has_proof;
  const reasons = (existing.review_reasons ?? []).filter(
    (r) => r === 'NOT_A_RECEIPT' && !confirmReceipt,
  );
  await client.query(
    `UPDATE expenses SET
       category_source = CASE WHEN category_id IS NULL THEN $3 ELSE category_source END,
       category_id = COALESCE(category_id, $4),
       has_proof = has_proof OR $5,
       proof_url = CASE WHEN $5 THEN $6 ELSE proof_url END,
       proof_public_id = CASE WHEN $5 THEN $7 ELSE proof_public_id END,
       image_sha256 = CASE WHEN $5 THEN $8 ELSE image_sha256 END,
       status = $9, review_reason = $10, review_reasons = $11, duplicate_of = NULL,
       updated_at = now()
     WHERE id = $1 AND user_id = $2`,
    [
      existing.id,
      userId,
      earlier.category_source,
      earlier.category_id,
      moveProof,
      earlier.proof_url,
      earlier.proof_public_id,
      earlier.image_sha256,
      reasons.length > 0 ? 'NEEDS_REVIEW' : 'LOGGED',
      reasons[0] ?? null,
      reasons,
    ],
  );
  await insertExpenseEvent(client, { expenseId: existing.id, userId, event: 'resolved_keep_new' });

  if (!earlier.proof_public_id) return null;
  const stillUsed = await client.query(
    'SELECT 1 FROM expenses WHERE user_id = $1 AND proof_public_id = $2 LIMIT 1',
    [userId, earlier.proof_public_id],
  );
  return stillUsed.rowCount === 0 ? earlier.proof_public_id : null;
}

export async function resolveExpense(userId, expenseId, { action, fields = {} }, { storageClient } = {}) {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    await acquireUserLock(client, userId);

    const existing = await fetchExpenseRow(client, userId, expenseId);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Expense not found.');
    }

    if (action === 'discard') {
      const delRes = await client.query(
        `DELETE FROM expenses WHERE id = $1 AND user_id = $2 RETURNING proof_public_id`,
        [expenseId, userId],
      );
      const proofPublicId = delRes.rows[0]?.proof_public_id ?? null;
      let shouldDeleteProof = false;
      if (proofPublicId) {
        const refRes = await client.query(
          `SELECT 1 FROM expenses WHERE proof_public_id = $1 AND user_id = $2 LIMIT 1`,
          [proofPublicId, userId],
        );
        shouldDeleteProof = refRes.rowCount === 0;
      }
      await client.query('COMMIT');
      if (shouldDeleteProof && storageClient) {
        await storageClient.destroy(proofPublicId).catch(() => {});
      }
      return { expense: null };
    }

    const userMeta = await fetchUserMeta(client, userId);
    const maxAmount = Number(process.env.MAX_AMOUNT || 1000000);

    if (action === 'keep_new') {
      const unusedPhoto = await replaceEarlier(client, userId, existing, {
        timezone: userMeta.timezone,
        confirmReceipt: fields.confirmReceipt,
      });
      const kept = await fetchExpenseRow(client, userId, expenseId);
      await client.query('COMMIT');
      if (unusedPhoto && storageClient) await storageClient.destroy(unusedPhoto).catch(() => {});
      return { expense: formatExpense(kept) };
    }

    let nextAmount = existing.amount !== null ? Number(existing.amount) : null;
    if (fields.amount !== undefined) {
      nextAmount = parseUserAmountInput(fields.amount);
    }

    let nextExpenseDate = existing.expense_date;
    if (fields.expenseDate !== undefined) {
      nextExpenseDate = fields.expenseDate;
    }

    let nextMerchant = existing.merchant;
    let nextMerchantKey = existing.merchant_key;
    if (fields.merchant !== undefined) {
      nextMerchant = fields.merchant ? fields.merchant.trim() : null;
      nextMerchantKey = normalizeMerchantKey(nextMerchant);
    }

    let nextCategoryId = existing.category_id;
    let nextCategorySource = existing.category_source;
    if (fields.categoryId !== undefined) {
      if (fields.categoryId === null) {
        nextCategoryId = null;
        nextCategorySource = null;
      } else {
        await assertCategoryOwned(client, userId, fields.categoryId);
        nextCategoryId = fields.categoryId;
        nextCategorySource = 'user';
      }
    }

    let nextNote = existing.note;
    if (fields.note !== undefined) {
      nextNote = fields.note ? fields.note.trim() : null;
    }

    if (action === 'keep_both') {
      if (existing.status !== 'DUPLICATE_FLAGGED') {
        throw new AppError(409, 'CONFLICT', 'Only duplicate-flagged expenses can use keep_both.');
      }
      if (nextAmount == null || isInvalidAmount(nextAmount, maxAmount)) {
        throw new AppError(400, 'VALIDATION', 'A valid amount is required.', {
          amount: 'A valid amount is required.',
        });
      }
      const dateCheck = validateDirectDate(nextExpenseDate, {
        timezone: userMeta.timezone,
        allowOld: Boolean(fields.confirmOldDate),
      });
      if (!dateCheck.ok) {
        throw new AppError(400, 'VALIDATION', 'A valid date is required.', {
          expenseDate: 'A valid date is required.',
        });
      }

      // Amount and date are valid by now, so only an unconfirmed "not a receipt" can remain.
      const remainingReasons = (existing.review_reasons || []).filter(
        (r) => r === 'NOT_A_RECEIPT' && !fields.confirmReceipt,
      );
      const nextStatus = remainingReasons.length === 0 ? 'LOGGED' : 'NEEDS_REVIEW';

      await client.query(
        `UPDATE expenses
         SET amount = $1,
             expense_date = $2,
             merchant = $3,
             merchant_key = $4,
             category_id = $5,
             category_source = $6,
             note = $7,
             dup_override = true,
             duplicate_of = NULL,
             status = $8,
             review_reason = $9,
             review_reasons = $10,
             updated_at = now()
         WHERE id = $11 AND user_id = $12`,
        [
          nextAmount.toFixed(2),
          dateCheck.expenseDate,
          nextMerchant,
          nextMerchantKey,
          nextCategoryId,
          nextCategorySource,
          nextNote,
          nextStatus,
          remainingReasons[0] ?? null,
          remainingReasons,
          expenseId,
          userId,
        ],
      );

      await insertExpenseEvent(client, {
        expenseId,
        userId,
        event: 'resolved_keep_both',
      });

      const updatedRow = await fetchExpenseRow(client, userId, expenseId);
      await client.query('COMMIT');
      return { expense: formatExpense(updatedRow) };
    }

    if (action === 'log') {
      if (existing.status === 'DUPLICATE_FLAGGED') {
        throw new AppError(409, 'CONFLICT', 'Duplicate expense must be resolved with keep_both or discard.');
      }

      if (nextAmount == null || isInvalidAmount(nextAmount, maxAmount)) {
        throw new AppError(
          400,
          'VALIDATION',
          'An amount must be above zero and within the limit.',
          { amount: 'An amount must be above zero and within the limit.' },
        );
      }

      const allowOld = Boolean(fields.confirmOldDate || fields.expenseDate);
      const dateCheck = validateDirectDate(nextExpenseDate, {
        timezone: userMeta.timezone,
        allowOld,
      });
      if (!dateCheck.ok) {
        const msg =
          dateCheck.reason === 'SUSPICIOUS_DATE'
            ? 'Date cannot be in the future.'
            : 'A valid date (YYYY-MM-DD) is required.';
        throw new AppError(400, 'VALIDATION', msg, { expenseDate: msg });
      }

      const existingReasons = Array.isArray(existing.review_reasons) ? existing.review_reasons : [];
      if (existingReasons.includes('NOT_A_RECEIPT') && !fields.confirmReceipt) {
        throw new AppError(400, 'VALIDATION', 'This entry was flagged as not a receipt.');
      }

      const nearDup = await findNearDuplicate(client, {
        userId,
        excludeId: expenseId,
        merchantKey: nextMerchantKey,
        amount: nextAmount.toFixed(2),
        expenseDate: dateCheck.expenseDate,
      });
      // Keep what the user entered even when it is a duplicate, so Keep both can finish it.
      const nextStatus = nearDup ? 'DUPLICATE_FLAGGED' : 'LOGGED';
      const nextReasons = nearDup ? ['NEAR_DUPLICATE'] : [];

      await client.query(
        `UPDATE expenses
         SET amount = $1,
             expense_date = $2,
             merchant = $3,
             merchant_key = $4,
             category_id = $5,
             category_source = $6,
             note = $7,
             status = $8,
             review_reason = $9,
             review_reasons = $10,
             duplicate_of = $11,
             updated_at = now()
         WHERE id = $12 AND user_id = $13`,
        [
          nextAmount.toFixed(2),
          dateCheck.expenseDate,
          nextMerchant,
          nextMerchantKey,
          nextCategoryId,
          nextCategorySource,
          nextNote,
          nextStatus,
          nextReasons[0] ?? null,
          nextReasons,
          nearDup?.id ?? null,
          expenseId,
          userId,
        ],
      );

      await insertExpenseEvent(client, {
        expenseId,
        userId,
        event: nearDup ? 'flagged_duplicate' : 'resolved_log',
      });

      if (nearDup) {
        await client.query('COMMIT');
        throw new AppError(409, 'CONFLICT', 'This looks like a duplicate expense.', {
          duplicateOf: nearDup,
        });
      }

      const updatedRow = await fetchExpenseRow(client, userId, expenseId);
      await client.query('COMMIT');
      return { expense: formatExpense(updatedRow) };
    }

    throw new AppError(400, 'VALIDATION', 'Invalid resolve action.');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteExpense(userId, expenseId, { storageClient } = {}) {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await acquireUserLock(client, userId);

    const res = await client.query(
      `DELETE FROM expenses WHERE id = $1 AND user_id = $2 RETURNING id, proof_public_id`,
      [expenseId, userId],
    );
    if (res.rowCount === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Expense not found.');
    }

    const proofPublicId = res.rows[0].proof_public_id ?? null;
    let shouldDeleteProof = false;
    if (proofPublicId) {
      const refRes = await client.query(
        `SELECT 1 FROM expenses WHERE proof_public_id = $1 AND user_id = $2 LIMIT 1`,
        [proofPublicId, userId],
      );
      shouldDeleteProof = refRes.rowCount === 0;
    }

    await client.query('COMMIT');

    if (shouldDeleteProof && storageClient) {
      await storageClient.destroy(proofPublicId).catch(() => {});
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function getExpenseProof(userId, expenseId, { storageClient }) {
  const pool = getPool();
  const res = await pool.query(
    `SELECT has_proof, proof_url, proof_public_id
     FROM expenses
     WHERE id = $1 AND user_id = $2`,
    [expenseId, userId],
  );
  if (res.rowCount === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Expense not found.');
  }
  const row = res.rows[0];
  if (!row.has_proof || !row.proof_public_id) {
    throw new AppError(404, 'NOT_FOUND', 'Receipt proof not found.');
  }
  return storageClient.fetchBytes({
    proofPublicId: row.proof_public_id,
    proofUrl: row.proof_url,
  });
}

export async function attachExpenseProof(userId, expenseId, image, { storageClient }) {
  const pool = getPool();

  const existingRes = await pool.query(
    `SELECT id, has_proof FROM expenses WHERE id = $1 AND user_id = $2`,
    [expenseId, userId],
  );
  if (existingRes.rowCount === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Expense not found.');
  }
  if (existingRes.rows[0].has_proof) {
    throw new AppError(409, 'CONFLICT', 'This expense already has a receipt attached.');
  }

  const preDup = await findExactProofDuplicateRow(pool, {
    userId,
    imageSha256: image.sha256,
    excludeId: expenseId,
  });
  if (preDup) {
    throw new AppError(409, 'CONFLICT', 'This receipt is already attached to another expense.', {
      duplicateOf: preDup.expense,
    });
  }

  const uploaded = await storageClient.upload({
    buffer: image.buffer,
    mimeType: image.mimeType,
    sha256: image.sha256,
    userId,
  });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await acquireUserLock(client, userId);

    const lockedRes = await client.query(
      `SELECT id, has_proof FROM expenses WHERE id = $1 AND user_id = $2`,
      [expenseId, userId],
    );
    if (lockedRes.rowCount === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Expense not found.');
    }
    if (lockedRes.rows[0].has_proof) {
      throw new AppError(409, 'CONFLICT', 'This expense already has a receipt attached.');
    }

    const dupRow = await findExactProofDuplicateRow(client, {
      userId,
      imageSha256: image.sha256,
      excludeId: expenseId,
    });
    if (dupRow) {
      throw new AppError(409, 'CONFLICT', 'This receipt is already attached to another expense.', {
        duplicateOf: dupRow.expense,
      });
    }

    await client.query('SAVEPOINT before_attach_proof');
    try {
      await client.query(
        `UPDATE expenses
         SET has_proof = true,
             proof_url = $1,
             proof_public_id = $2,
             image_sha256 = $3,
             updated_at = now()
         WHERE id = $4 AND user_id = $5`,
        [uploaded.proofUrl, uploaded.proofPublicId, image.sha256, expenseId, userId],
      );
      await client.query('RELEASE SAVEPOINT before_attach_proof');
    } catch (err) {
      if (err.code === '23505') {
        await client.query('ROLLBACK TO SAVEPOINT before_attach_proof');
        const original = await findExactProofDuplicateRow(client, {
          userId,
          imageSha256: image.sha256,
          excludeId: expenseId,
        });
        throw new AppError(
          409,
          'CONFLICT',
          'This receipt is already attached to another expense.',
          { duplicateOf: original?.expense ?? null },
        );
      }
      throw err;
    }

    await insertExpenseEvent(client, {
      expenseId,
      userId,
      event: 'proof_attached',
    });

    const updatedRow = await fetchExpenseRow(client, userId, expenseId);
    await client.query('COMMIT');
    return { expense: formatExpense(updatedRow) };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    await storageClient.destroy(uploaded.proofPublicId).catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
