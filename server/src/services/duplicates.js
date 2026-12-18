import { EXPENSE_SELECT_COLS, formatExpense } from './expenseModel.js';

export async function findExactProofDuplicateRow(
  db,
  { userId, imageSha256, excludeId = null },
) {
  if (!imageSha256) return null;
  const res = await db.query(
    `SELECT ${EXPENSE_SELECT_COLS}, e.proof_url, e.proof_public_id
     FROM expenses e
     LEFT JOIN categories c ON c.id = e.category_id AND c.user_id = e.user_id
     WHERE e.user_id = $1
       AND e.image_sha256 = $2
       AND ($3::uuid IS NULL OR e.id <> $3)
     ORDER BY e.logged_at ASC, e.id ASC
     LIMIT 1`,
    [userId, imageSha256, excludeId],
  );
  if (res.rowCount === 0) return null;
  const row = res.rows[0];
  return {
    id: row.id,
    proofUrl: row.proof_url ?? null,
    proofPublicId: row.proof_public_id ?? null,
    expense: formatExpense(row),
  };
}

export async function findNearDuplicate(
  client,
  { userId, excludeId = null, merchantKey, amount, expenseDate, sameDayOnly = false },
) {
  if (!merchantKey || amount == null || !expenseDate) {
    return null;
  }
  const dayWindow = sameDayOnly ? 0 : 1;
  const res = await client.query(
    `SELECT ${EXPENSE_SELECT_COLS}
     FROM expenses e
     LEFT JOIN categories c ON c.id = e.category_id AND c.user_id = e.user_id
     WHERE e.user_id = $1
       AND ($2::uuid IS NULL OR e.id <> $2)
       AND e.status <> 'DUPLICATE_FLAGGED'
       AND e.merchant_key = $3
       AND e.amount = $4::numeric(12,2)
       AND e.expense_date BETWEEN ($5::date - $6::int) AND ($5::date + $6::int)
     ORDER BY e.logged_at ASC
     LIMIT 1`,
    [userId, excludeId, merchantKey, String(amount), expenseDate, dayWindow],
  );
  return res.rows[0] ? formatExpense(res.rows[0]) : null;
}

const INSERT_EXPENSE_SQL = `
  INSERT INTO expenses (
    user_id, category_id, category_source, amount, currency,
    merchant, merchant_key, note, expense_date, expense_time,
    logged_at, source, has_proof, proof_url, proof_public_id,
    image_sha256, status, review_reason, review_reasons, duplicate_of,
    raw_input, extraction, prompt_version, dup_override
  )
  VALUES (
    $1, $2, $3, $4, $5,
    $6, $7, $8, $9, $10,
    $11, $12, $13, $14, $15,
    $16, $17, $18, $19, $20,
    $21, $22, $23, $24
  )
  RETURNING id
`;

export async function insertExpenseWithSavepoint(client, entry) {
  const {
    userId,
    categoryId,
    categorySource,
    amountStr,
    currency,
    merchant,
    merchantKey,
    note,
    expenseDate,
    expenseTime,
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
    rawInput,
    extractionJson,
    promptVersion,
    dupOverride = false,
  } = entry;

  const baseParams = [
    userId,
    categoryId,
    categorySource,
    amountStr,
    currency,
    merchant,
    merchantKey,
    note,
    expenseDate,
    expenseTime,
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
    rawInput,
    extractionJson,
    promptVersion,
    dupOverride,
  ];

  await client.query('SAVEPOINT before_expense_insert');
  try {
    const insertRes = await client.query(INSERT_EXPENSE_SQL, baseParams);
    await client.query('RELEASE SAVEPOINT before_expense_insert');
    return {
      expenseId: insertRes.rows[0].id,
      status,
      reviewReasons,
      duplicateOfObj: null,
      wasSavepointFallback: false,
    };
  } catch (err) {
    if (err.code === '23505' && imageSha256) {
      await client.query('ROLLBACK TO SAVEPOINT before_expense_insert');
      const original = await findExactProofDuplicateRow(client, { userId, imageSha256 });
      const nextReasons = [
        'EXACT_PROOF',
        ...(Array.isArray(reviewReasons)
          ? reviewReasons.filter((r) => r !== 'EXACT_PROOF')
          : []),
      ];
      const fallbackParams = [...baseParams];
      fallbackParams[13] = original?.proofUrl ?? proofUrl;
      fallbackParams[14] = original?.proofPublicId ?? proofPublicId;
      fallbackParams[16] = 'DUPLICATE_FLAGGED';
      fallbackParams[17] = 'EXACT_PROOF';
      fallbackParams[18] = nextReasons;
      fallbackParams[19] = original?.id ?? duplicateOfId;

      const retryRes = await client.query(INSERT_EXPENSE_SQL, fallbackParams);
      await client.query('RELEASE SAVEPOINT before_expense_insert');
      return {
        expenseId: retryRes.rows[0].id,
        status: 'DUPLICATE_FLAGGED',
        reviewReasons: nextReasons,
        duplicateOfObj: original?.expense ?? null,
        wasSavepointFallback: true,
      };
    }
    throw err;
  }
}
