import { describe, expect, it } from 'vitest';
import { normalizeMerchantKey } from '../src/rules/merchant.js';
import { resolveDate, resolveTimeHint } from '../src/rules/date.js';
import { isAmountGrounded, isInvalidAmount } from '../src/rules/amount.js';
import { hasCurrencyMismatch } from '../src/rules/currency.js';
import { matchCategory } from '../src/rules/category.js';
import { evaluateIntakeRules } from '../src/rules/status.js';
import { makeFakeExtraction } from '../src/llm/fakeLlm.js';

const CATEGORIES = [
  { id: 'cat-food', name: 'Food' },
  { id: 'cat-transport', name: 'Transport' },
  { id: 'cat-bills', name: 'Bills' },
];

// 2026-11-18T20:00:00Z is 2026-11-19T01:30:00+05:30 in Asia/Kolkata (tests timezone boundary)
const REF_NOW = new Date('2026-11-18T20:00:00.000Z');

describe('merchant key normalization', () => {
  it('lowercases, strips accents/punctuation, drops trailing corporate suffixes, collapses spaces', () => {
    expect(normalizeMerchantKey('Café Blue—Kettle Pvt. Ltd.')).toBe('cafe blue kettle');
    expect(normalizeMerchantKey('Lantern   Stores Private Limited')).toBe('lantern stores');
    expect(normalizeMerchantKey('  ...  ')).toBeNull();
    expect(normalizeMerchantKey('Pvt Ltd')).toBeNull();
    expect(normalizeMerchantKey(null)).toBeNull();
  });
});

describe('date and time_hint resolution', () => {
  it('uses chrono en.GB day-before-month and user timezone', () => {
    const res = resolveDate({
      dateText: '3/11',
      note: 'refund -120 Lantern Stores 3/11',
      source: 'text',
      loggedAt: REF_NOW,
      timezone: 'Asia/Kolkata',
    });
    expect(res.expenseDate).toBe('2026-11-03');
    expect(res.reason).toBeNull();
  });

  it('resolves today/aaj and yesterday/last night in user timezone', () => {
    const aaj = resolveDate({
      dateText: 'aaj',
      note: 'auto 65 aaj',
      source: 'text',
      loggedAt: REF_NOW,
      timezone: 'Asia/Kolkata',
    });
    expect(aaj.expenseDate).toBe('2026-11-19');

    const lastNight = resolveDate({
      dateText: 'last night',
      note: 'dinner 400 last night',
      source: 'text',
      loggedAt: REF_NOW,
      timezone: 'Asia/Kolkata',
    });
    expect(lastNight.expenseDate).toBe('2026-11-18');
    expect(lastNight.expenseTime).toBe('22:00');
  });

  it('treats kal as ambiguous (MISSING_DATE)', () => {
    const res = resolveDate({
      dateText: 'kal',
      note: 'lunch 150 kal',
      source: 'text',
      loggedAt: REF_NOW,
      timezone: 'Asia/Kolkata',
    });
    expect(res.expenseDate).toBeNull();
    expect(res.reason).toBe('MISSING_DATE');
  });

  it('requires date_text to appear in note for text/voice, but not for upload', () => {
    const hallucinated = resolveDate({
      dateText: 'yesterday',
      note: 'lunch 150',
      source: 'text',
      loggedAt: REF_NOW,
    });
    expect(hallucinated.reason).toBe('MISSING_DATE');

    const upload = resolveDate({
      dateText: '15 Nov 2026',
      note: null,
      source: 'upload',
      loggedAt: REF_NOW,
    });
    expect(upload.expenseDate).toBe('2026-11-15');
    expect(upload.reason).toBeNull();
  });

  it('flags SUSPICIOUS_DATE when >1 day ahead or >5 years old', () => {
    const future = resolveDate({
      dateText: '21 Nov 2026',
      note: 'ticket 21 Nov 2026',
      source: 'text',
      loggedAt: REF_NOW,
      timezone: 'Asia/Kolkata',
    });
    expect(future.reason).toBe('SUSPICIOUS_DATE');

    const tomorrowAllowed = resolveDate({
      dateText: '20 Nov 2026',
      note: 'ticket 20 Nov 2026',
      source: 'text',
      loggedAt: REF_NOW,
      timezone: 'Asia/Kolkata',
    });
    expect(tomorrowAllowed.reason).toBeNull();

    const old = resolveDate({
      dateText: '01 Jan 2020',
      note: 'old 01 Jan 2020',
      source: 'text',
      loggedAt: REF_NOW,
      timezone: 'Asia/Kolkata',
    });
    expect(old.reason).toBe('SUSPICIOUS_DATE');
  });

  it('maps time_hint words and clock times', () => {
    expect(resolveTimeHint({ timeHint: 'morning' })).toBe('09:00');
    expect(resolveTimeHint({ timeHint: 'afternoon' })).toBe('14:00');
    expect(resolveTimeHint({ timeHint: 'evening' })).toBe('19:00');
    expect(resolveTimeHint({ timeHint: 'night' })).toBe('22:00');
    expect(resolveTimeHint({ timeHint: '7:30 pm' })).toBe('19:30');
    expect(resolveTimeHint({ timeHint: 'subah' })).toBeNull();
  });
});

describe('amount grounding, bounds, currency, and category', () => {
  it('grounds digits, commas, decimals, and k suffix; rejects number words; skips images', () => {
    expect(isAmountGrounded(180, 'spent 180 at cafe', 'text')).toBe(true);
    expect(isAmountGrounded(1250.5, 'paid ₹1,250.50', 'text')).toBe(true);
    expect(isAmountGrounded(1500, 'shoes 1.5k', 'voice')).toBe(true);
    expect(isAmountGrounded(200, 'two hundred rupees', 'text')).toBe(false);
    expect(isAmountGrounded(99999, 'lunch at Maple Mess', 'text')).toBe(false);
    expect(isAmountGrounded(99999, null, 'upload')).toBe(true);
  });

  it('validates amount bounds without clamping', () => {
    expect(isInvalidAmount(0, 1000000)).toBe(true);
    expect(isInvalidAmount(-50, 1000000)).toBe(true);
    expect(isInvalidAmount(1000001, 1000000)).toBe(true);
    expect(isInvalidAmount(180, 1000000)).toBe(false);
    expect(isInvalidAmount(null, 1000000)).toBe(false);
  });

  it('detects currency mismatch from extraction or note tokens', () => {
    expect(hasCurrencyMismatch({ extractionCurrency: 'USD', userCurrency: 'INR' })).toBe(true);
    expect(hasCurrencyMismatch({ extractionCurrency: null, note: 'paid $12', userCurrency: 'INR' })).toBe(true);
    expect(hasCurrencyMismatch({ extractionCurrency: null, note: '20 eur', userCurrency: 'INR' })).toBe(true);
    expect(hasCurrencyMismatch({ extractionCurrency: null, note: '15 gbp', userCurrency: 'INR' })).toBe(true);
    expect(hasCurrencyMismatch({ extractionCurrency: 'INR', note: '₹180', userCurrency: 'INR' })).toBe(false);
  });

  it('matches user category case-insensitively and never creates one', () => {
    expect(matchCategory('food', CATEGORIES)).toEqual({
      categoryId: 'cat-food',
      categoryName: 'Food',
      categorySource: 'model',
    });
    expect(matchCategory('UnknownCat', CATEGORIES)).toEqual({
      categoryId: null,
      categoryName: null,
      categorySource: null,
    });
  });
});

describe('evaluateIntakeRules (every row of INTAKE_RULES.md)', () => {
  it('handles AI_UNAVAILABLE and INVALID_OUTPUT', () => {
    const aiDown = evaluateIntakeRules({ llmResult: { ok: false, reason: 'AI_UNAVAILABLE' } });
    expect(aiDown.status).toBe('NEEDS_REVIEW');
    expect(aiDown.reviewReasons).toEqual(['AI_UNAVAILABLE']);

    const badJson = evaluateIntakeRules({ llmResult: { ok: false, reason: 'INVALID_OUTPUT' } });
    expect(badJson.status).toBe('NEEDS_REVIEW');
    expect(badJson.reviewReasons).toEqual(['INVALID_OUTPUT']);
  });

  it('flags NOT_A_RECEIPT for upload when is_receipt_like is false', () => {
    const res = evaluateIntakeRules({
      llmResult: { ok: true, data: makeFakeExtraction({ is_receipt_like: false, date_text: 'today' }) },
      source: 'upload',
      loggedAt: REF_NOW,
    });
    expect(res.status).toBe('NEEDS_REVIEW');
    expect(res.reviewReasons).toContain('NOT_A_RECEIPT');
  });

  it('flags CURRENCY_MISMATCH and stores amount as null', () => {
    const res = evaluateIntakeRules({
      llmResult: { ok: true, data: makeFakeExtraction({ amount: 12, currency: 'USD', date_text: 'today' }) },
      note: '12 dollars today',
      source: 'text',
      loggedAt: REF_NOW,
    });
    expect(res.status).toBe('NEEDS_REVIEW');
    expect(res.reviewReasons).toEqual(['CURRENCY_MISMATCH']);
    expect(res.amount).toBeNull();
  });

  it('flags INVALID_AMOUNT and stores amount as null', () => {
    const res = evaluateIntakeRules({
      llmResult: { ok: true, data: makeFakeExtraction({ amount: -120, date_text: 'today' }) },
      note: 'refund -120 today',
      source: 'text',
      loggedAt: REF_NOW,
    });
    expect(res.status).toBe('NEEDS_REVIEW');
    expect(res.reviewReasons).toEqual(['INVALID_AMOUNT']);
    expect(res.amount).toBeNull();
  });

  it('flags MISSING_AMOUNT and UNGROUNDED_AMOUNT', () => {
    const missing = evaluateIntakeRules({
      llmResult: { ok: true, data: makeFakeExtraction({ amount: null, date_text: 'today' }) },
      note: 'paid bill today',
      source: 'text',
      loggedAt: REF_NOW,
    });
    expect(missing.reviewReasons).toEqual(['MISSING_AMOUNT']);

    const ungrounded = evaluateIntakeRules({
      llmResult: { ok: true, data: makeFakeExtraction({ amount: 99999, date_text: 'today' }) },
      note: 'lunch today',
      source: 'text',
      loggedAt: REF_NOW,
    });
    expect(ungrounded.reviewReasons).toEqual(['UNGROUNDED_AMOUNT']);
    expect(ungrounded.amount).toBeNull();
  });

  it('collects multiple reasons in priority order', () => {
    const res = evaluateIntakeRules({
      llmResult: {
        ok: true,
        data: makeFakeExtraction({
          is_receipt_like: false,
          currency: 'USD',
          amount: 0,
          date_text: null,
        }),
      },
      source: 'upload',
      loggedAt: REF_NOW,
    });
    expect(res.status).toBe('NEEDS_REVIEW');
    expect(res.reviewReasons).toEqual([
      'NOT_A_RECEIPT',
      'CURRENCY_MISMATCH',
      'INVALID_AMOUNT',
      'MISSING_DATE',
    ]);
    expect(res.reviewReason).toBe('NOT_A_RECEIPT');
  });

  it('logs valid expense even when category is missing', () => {
    const res = evaluateIntakeRules({
      llmResult: {
        ok: true,
        data: makeFakeExtraction({
          amount: 180,
          currency: 'INR',
          merchant: 'Blue Kettle Cafe',
          category_suggestion: 'Nonexistent',
          date_text: 'today',
          time_hint: 'evening',
        }),
      },
      note: 'spent 180 at Blue Kettle Cafe today evening',
      source: 'text',
      userCategories: CATEGORIES,
      loggedAt: REF_NOW,
    });
    expect(res.status).toBe('LOGGED');
    expect(res.reviewReasons).toEqual([]);
    expect(res.reviewReason).toBeNull();
    expect(res.amount).toBe(180);
    expect(res.categoryId).toBeNull();
    expect(res.expenseDate).toBe('2026-11-19');
    expect(res.expenseTime).toBe('19:00');
  });
});
