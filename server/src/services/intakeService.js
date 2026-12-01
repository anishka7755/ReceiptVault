import { getPool } from '../db/pool.js';
import { evaluateIntakeRules } from '../rules/status.js';
import { buildReply } from './replyBuilder.js';
import {
  EXPENSE_SELECT_COLS,
  acquireUserLock,
  findNearDuplicate,
  formatExpense,
  insertExpenseEvent,
} from './expenseService.js';

export async function processTextIntake({
  userId,
  note,
  source = 'text',
  llmClient,
  loggedAt = new Date(),
}) {
  const pool = getPool();

  // 1. Load user metadata and categories before calling LLM
  const userRes = await pool.query(
    `SELECT timezone, currency FROM users WHERE id = $1`,
    [userId],
  );
  const userMeta = userRes.rows[0] || { timezone: 'Asia/Kolkata', currency: 'INR' };

  const catRes = await pool.query(
    `SELECT id, name, color FROM categories WHERE user_id = $1 ORDER BY created_at ASC`,
    [userId],
  );
  const userCategories = catRes.rows;

  // 2. Call untrusted extractor
  const llmResult = await llmClient.extract({
    note,
    image: null,
    categories: userCategories.map((c) => c.name),
  });

  // 3. Evaluate pure server rules
  const evalResult = evaluateIntakeRules({
    llmResult,
    note,
    source,
    userCategories,
    userCurrency: userMeta.currency,
    timezone: userMeta.timezone,
    loggedAt,
  });

  // 4. Duplicate check and insert in one transaction under advisory lock
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await acquireUserLock(client, userId);

    let status = evalResult.status;
    let reviewReason = evalResult.reviewReason;
    let reviewReasons = evalResult.reviewReasons;
    let duplicateOfId = null;
    let duplicateOfObj = null;

    if (reviewReasons.length === 0) {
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

    const insertRes = await client.query(
      `INSERT INTO expenses (
         user_id, category_id, category_source, amount, currency,
         merchant, merchant_key, note, expense_date, expense_time,
         logged_at, source, has_proof, status, review_reason,
         review_reasons, duplicate_of, raw_input, extraction, prompt_version
       )
       VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, $8, $9, $10,
         $11, $12, false, $13, $14,
         $15, $16, $17, $18, $19
       )
       RETURNING id`,
      [
        userId,
        evalResult.categoryId,
        evalResult.categorySource,
        evalResult.amount != null ? evalResult.amount.toFixed(2) : null,
        evalResult.currency,
        evalResult.merchant,
        evalResult.merchantKey,
        note,
        evalResult.expenseDate,
        evalResult.expenseTime,
        loggedAt,
        source,
        status,
        reviewReason,
        reviewReasons,
        duplicateOfId,
        note,
        llmResult?.data ? JSON.stringify(llmResult.data) : null,
        llmResult?.meta?.prompt_version ?? null,
      ],
    );

    const expenseId = insertRes.rows[0].id;

    await insertExpenseEvent(client, {
      expenseId,
      userId,
      event: 'created',
      detail: {
        source,
        status,
        reviewReasons,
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

    return buildReply({
      expense: formatExpense(rowRes.rows[0]),
      duplicateOf: duplicateOfObj,
      rawExtraction: llmResult?.data ?? null,
      timezone: userMeta.timezone,
      now: loggedAt,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
