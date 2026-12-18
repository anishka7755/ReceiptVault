import { formatINR, formatShortDate } from './format.js';

const LABELS = {
  NEAR_DUPLICATE: 'Possible duplicate',
  EXACT_PROOF: 'Same receipt',
  MISSING_AMOUNT: 'Missing amount',
  UNGROUNDED_AMOUNT: 'Unclear amount',
  MISSING_DATE: 'Missing date',
  SUSPICIOUS_DATE: 'Check date',
  CURRENCY_MISMATCH: 'Not rupees',
  INVALID_AMOUNT: 'Invalid amount',
  NOT_A_RECEIPT: 'Not a receipt',
  AI_UNAVAILABLE: 'Could not read',
  INVALID_OUTPUT: 'Could not read',
};

export const reasonLabel = (reason) => LABELS[reason] || 'Needs review';

function describeEarlier(earlier) {
  const place = earlier.merchant ? ` at ${earlier.merchant}` : '';
  const date = earlier.expenseDate ? ` on ${formatShortDate(earlier.expenseDate)}` : '';
  return { amount: earlier.amount ? `${formatINR(earlier.amount)} ` : '', rest: `${place}${date}` };
}

/** Why an entry is waiting, in one or two plain sentences. */
export function describeReview(item) {
  const typed = item.note ? `You typed “${item.note}”` : '';
  const said = typed ? `${typed}. ` : '';
  const suggested = item.suggestedAmount ? formatINR(item.suggestedAmount.value) : '';

  if (item.status === 'DUPLICATE_FLAGGED') {
    if (!item.earlier) return 'The earlier entry is gone. Keep this one or discard it.';
    const { amount, rest } = describeEarlier(item.earlier);
    return item.reviewReason === 'EXACT_PROOF'
      ? `This receipt is already saved with the ${amount}entry${rest}.`
      : `Matches another ${amount}entry${rest}.`;
  }

  switch (item.reviewReason) {
    case 'MISSING_AMOUNT':
      if (suggested) {
        return `${typed ? `${typed} without a figure.` : 'No amount was given.'} Confirm your usual ${suggested} or discard.`;
      }
      return `${typed ? `${typed} without a figure.` : 'No amount was given.'} Enter the amount to record it.`;
    case 'UNGROUNDED_AMOUNT':
      return suggested
        ? `${said}Confirm ${suggested}, or edit it if that is wrong.`
        : `${said}Enter the amount to record it.`;
    case 'MISSING_DATE':
      return 'No date was given. Choose the date to record it.';
    case 'SUSPICIOUS_DATE':
      return `${said}The date is in the future or over 5 years old. Check it.`;
    case 'CURRENCY_MISMATCH':
      return `${said}That is not rupees. Enter the amount in rupees.`;
    case 'INVALID_AMOUNT':
      return `${said}The amount must be above zero and within the limit.`;
    case 'NOT_A_RECEIPT':
      return 'The photo does not look like a receipt. Check the details if you want to keep it.';
    case 'AI_UNAVAILABLE':
    case 'INVALID_OUTPUT':
      return `${said}The details could not be read. Fill them in to record it.`;
    default:
      return `${said}Check the details to record it.`;
  }
}
