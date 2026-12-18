import { getZonedParts } from '../rules/date.js';
import { groupIndian } from '../rules/searchQuery.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2026-11-26' -> '26 Nov 2026' */
function formatDateDisplay(ymd) {
  const [year, month, day] = ymd.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function getTodayAndYesterdayYmd(timezone = 'Asia/Kolkata', now = new Date()) {
  const ref = getZonedParts(now, timezone);
  const todayDt = new Date(Date.UTC(ref.year, ref.month - 1, ref.day));
  const yestDt = new Date(Date.UTC(ref.year, ref.month - 1, ref.day - 1));
  const fmt = (d) =>
    `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  return { today: fmt(todayDt), yesterday: fmt(yestDt) };
}

function formatAmountDisplay(amount) {
  if (amount == null) return '';
  const str = String(amount);
  return groupIndian(str.endsWith('.00') ? str.slice(0, -3) : str);
}

const HELD_MESSAGES = {
  AI_UNAVAILABLE: 'I could not read this right now. It is saved in Review.',
  INVALID_OUTPUT: 'I could not read this right now. It is saved in Review.',
  NOT_A_RECEIPT: 'This does not look like a receipt. Saved in Review.',
  CURRENCY_MISMATCH: 'That is not rupees. I saved it in Review.',
  INVALID_AMOUNT: 'An amount must be above zero and within the limit. Saved in Review.',
  SUSPICIOUS_DATE: 'That date looks wrong. Saved in Review.',
};

const BLOCKING_HELD_ORDER = [
  'AI_UNAVAILABLE',
  'INVALID_OUTPUT',
  'NOT_A_RECEIPT',
  'CURRENCY_MISMATCH',
  'INVALID_AMOUNT',
  'SUSPICIOUS_DATE',
];

/**
 * Build a fixed server Reply object from an expense, optional duplicateOf, and raw extraction.
 */
export function buildReply({
  expense,
  duplicateOf = null,
  rawExtraction = null,
  timezone = 'Asia/Kolkata',
  now = new Date(),
  overrideHeldMessage = null,
  usualAmount = null,
} = {}) {
  if (expense.status === 'LOGGED') {
    const parts = [`Done ✓ ₹${formatAmountDisplay(expense.amount)}`];
    if (expense.merchant) {
      parts[0] += ` at ${expense.merchant}`;
    }
    if (expense.category?.name) {
      parts.push(expense.category.name);
    }
    if (expense.expenseDate) {
      parts.push(formatDateDisplay(expense.expenseDate));
    }
    return {
      kind: 'logged',
      message: parts.join(' · '),
      expense,
      actions: ['undo', 'edit'],
    };
  }

  if (expense.status === 'DUPLICATE_FLAGGED') {
    let message;
    if (expense.amount == null) {
      message = 'This receipt was already added.';
    } else {
      const amt = formatAmountDisplay(expense.amount);
      const merchantPart = expense.merchant ? ` at ${expense.merchant}` : '';
      const datePart = expense.expenseDate ? ` on ${formatDateDisplay(expense.expenseDate)}` : '';
      message = `This looks like ₹${amt}${merchantPart}${datePart}. Is it a second payment?`;
    }
    return {
      kind: 'duplicate',
      message,
      expense,
      duplicateOf,
      actions: ['keep_both', 'discard'],
    };
  }

  if (overrideHeldMessage) {
    return {
      kind: 'held',
      message: overrideHeldMessage,
      expense,
      actions: ['edit', 'discard'],
    };
  }

  const reasons = Array.isArray(expense.reviewReasons) ? expense.reviewReasons : [];

  for (const code of BLOCKING_HELD_ORDER) {
    if (reasons.includes(code)) {
      return {
        kind: 'held',
        message: HELD_MESSAGES[code],
        expense,
        actions: ['edit', 'discard'],
      };
    }
  }

  // One question at a time: amount first, then date.
  if (reasons.includes('MISSING_AMOUNT')) {
    const merchantPart = expense.merchant ? ` for ${expense.merchant}` : '';
    return {
      kind: 'question',
      message: `How much did you pay${merchantPart}?`,
      expense,
      question: {
        field: 'amount',
        chips: [
          ...(usualAmount
            ? [{ label: `Usual: ₹${formatAmountDisplay(usualAmount)}`, value: usualAmount }]
            : []),
          { label: 'Decide later', value: 'later' },
        ],
      },
      actions: ['later', 'edit', 'discard'],
    };
  }

  if (reasons.includes('UNGROUNDED_AMOUNT')) {
    const rawAmt = rawExtraction?.amount ?? expense.amount;
    const amtDisplay = formatAmountDisplay(rawAmt);
    const chips = [];
    if (rawAmt != null) {
      chips.push({ label: `Yes, ₹${amtDisplay}`, value: String(rawAmt) });
    }
    chips.push({ label: 'Decide later', value: 'later' });
    return {
      kind: 'question',
      message: `Did you pay ₹${amtDisplay}?`,
      expense,
      question: {
        field: 'confirm_amount',
        chips,
      },
      actions: ['later', 'edit', 'discard'],
    };
  }

  if (reasons.includes('MISSING_DATE')) {
    const { today, yesterday } = getTodayAndYesterdayYmd(timezone, now);
    return {
      kind: 'question',
      message: 'When did you pay?',
      expense,
      question: {
        field: 'date',
        chips: [
          { label: 'Today', value: today },
          { label: 'Yesterday', value: yesterday },
          { label: 'Decide later', value: 'later' },
        ],
      },
      actions: ['later', 'edit', 'discard'],
    };
  }

  return {
    kind: 'held',
    message: 'Saved in Review.',
    expense,
    actions: ['edit', 'discard'],
  };
}

/**
 * Several expenses from one message. Entries that only miss a date share one question, so
 * the user answers it once.
 */
export function buildMultiReply(replies) {
  const undated = replies.filter((r) => r.kind === 'question' && r.question.field === 'date');
  return {
    kind: 'multi',
    message: `I found ${replies.length} expenses.`,
    replies,
    sharedQuestion:
      undated.length > 1
        ? {
            ...undated[0].question,
            message: `When did you pay for these ${undated.length}?`,
            expenseIds: undated.map((r) => r.expense.id),
          }
        : null,
  };
}
