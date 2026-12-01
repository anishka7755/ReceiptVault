const TRAILING_CORP_SUFFIX = /\s+\b(pvt|ltd|private|limited)$/;

/**
 * Normalize a merchant name for matching and habit grouping.
 * Lowercase, Unicode NFKD, drop accents and punctuation,
 * remove trailing pvt/ltd/private/limited, collapse spaces.
 */
export function normalizeMerchantKey(merchant) {
  if (!merchant || typeof merchant !== 'string') return null;

  let key = merchant
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  while (TRAILING_CORP_SUFFIX.test(key)) {
    key = key.replace(TRAILING_CORP_SUFFIX, '').trim();
  }

  // Handle single-word suffix if the entire string was just e.g. "ltd"
  if (/^(pvt|ltd|private|limited)$/.test(key)) {
    return null;
  }

  return key || null;
}
