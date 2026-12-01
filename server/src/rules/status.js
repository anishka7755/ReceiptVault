import { normalizeMerchantKey } from './merchant.js';
import { resolveDate } from './date.js';
import { isAmountGrounded, isInvalidAmount } from './amount.js';
import { hasCurrencyMismatch } from './currency.js';
import { matchCategory } from './category.js';

/**
 * Pure intake rules evaluator (no DB, no I/O).
 * Collects all review_reasons in priority order from INTAKE_RULES.md.
 */
export function evaluateIntakeRules({
  llmResult,
  note = null,
  source = 'text',
  userCategories = [],
  userCurrency = 'INR',
  timezone = 'Asia/Kolkata',
  loggedAt = new Date(),
  maxAmount = Number(process.env.MAX_AMOUNT || 1000000),
} = {}) {
  const reasons = [];

  if (!llmResult || !llmResult.ok) {
    const failureReason =
      llmResult?.reason === 'INVALID_OUTPUT' ? 'INVALID_OUTPUT' : 'AI_UNAVAILABLE';
    reasons.push(failureReason);

    return {
      status: 'NEEDS_REVIEW',
      reviewReason: reasons[0],
      reviewReasons: reasons,
      amount: null,
      currency: userCurrency,
      merchant: null,
      merchantKey: null,
      categoryId: null,
      categorySource: null,
      expenseDate: null,
      expenseTime: null,
    };
  }

  const ext = llmResult.data;

  // 1. NOT_A_RECEIPT (image and is_receipt_like === false)
  if (source === 'upload' && ext.is_receipt_like === false) {
    reasons.push('NOT_A_RECEIPT');
  }

  // 2. CURRENCY_MISMATCH
  const currencyMismatch = hasCurrencyMismatch({
    extractionCurrency: ext.currency,
    note,
    userCurrency,
  });
  if (currencyMismatch) {
    reasons.push('CURRENCY_MISMATCH');
  }

  // 3. INVALID_AMOUNT / MISSING_AMOUNT / UNGROUNDED_AMOUNT
  const invalidAmount = isInvalidAmount(ext.amount, maxAmount);
  const missingAmount = ext.amount === null || ext.amount === undefined;
  const ungroundedAmount =
    !invalidAmount && !missingAmount && !isAmountGrounded(ext.amount, note, source);

  if (invalidAmount) {
    reasons.push('INVALID_AMOUNT');
  } else if (missingAmount) {
    reasons.push('MISSING_AMOUNT');
  } else if (ungroundedAmount) {
    reasons.push('UNGROUNDED_AMOUNT');
  }

  // 4. SUSPICIOUS_DATE / MISSING_DATE
  const dateRes = resolveDate({
    dateText: ext.date_text,
    timeHint: ext.time_hint,
    note,
    source,
    loggedAt,
    timezone,
  });
  if (dateRes.reason) {
    reasons.push(dateRes.reason);
  }

  // For CURRENCY_MISMATCH, INVALID_AMOUNT, UNGROUNDED_AMOUNT store amount NULL; raw value stays in extraction.
  const shouldNullAmount =
    currencyMismatch || invalidAmount || missingAmount || ungroundedAmount;
  const storedAmount = shouldNullAmount ? null : ext.amount;

  const cat = matchCategory(ext.category_suggestion, userCategories);
  const merchant = ext.merchant ?? null;
  const merchantKey = normalizeMerchantKey(merchant);

  return {
    status: reasons.length > 0 ? 'NEEDS_REVIEW' : 'LOGGED',
    reviewReason: reasons[0] ?? null,
    reviewReasons: reasons,
    amount: storedAmount,
    currency: userCurrency,
    merchant,
    merchantKey,
    categoryId: cat.categoryId,
    categorySource: cat.categorySource,
    expenseDate: dateRes.expenseDate,
    expenseTime: dateRes.expenseTime,
  };
}
