const NUMBER_TOKEN_RE = /-?\d[\d,]*(?:\.\d+)?k?/gi;

/**
 * Parse numeric tokens (digits with optional commas, decimals, or k suffix) from a note
 * and check whether `amount` matches one of them.
 * Skipped for image uploads ('upload').
 */
export function isAmountGrounded(amount, note, source = 'text') {
  if (source === 'upload') return true;
  if (amount == null || typeof amount !== 'number' || !Number.isFinite(amount)) {
    return false;
  }
  if (typeof note !== 'string' || !note.trim()) return false;

  const matches = note.match(NUMBER_TOKEN_RE);
  if (!matches) return false;

  for (const rawToken of matches) {
    let token = rawToken.replace(/,/g, '').toLowerCase();
    let multiplier = 1;
    if (token.endsWith('k')) {
      multiplier = 1000;
      token = token.slice(0, -1);
    }
    const val = Number(token) * multiplier;
    if (Number.isFinite(val) && Math.abs(val - amount) < 1e-6) {
      return true;
    }
  }

  return false;
}

export function isInvalidAmount(amount, maxAmount = Number(process.env.MAX_AMOUNT || 1000000)) {
  if (amount == null) return false;
  // Less than half a paisa would be saved as zero
  return (
    typeof amount !== 'number' ||
    !Number.isFinite(amount) ||
    Math.round(amount * 100) < 1 ||
    amount > maxAmount
  );
}
