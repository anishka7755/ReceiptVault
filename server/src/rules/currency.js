const FOREIGN_PATTERNS = [
  { code: 'USD', regex: /\$|\b(?:usd|dollars?)\b/i },
  { code: 'EUR', regex: /\b(?:eur|euros?)\b/i },
  { code: 'GBP', regex: /\b(?:gbp)\b/i },
];

export function hasCurrencyMismatch({
  extractionCurrency = null,
  note = null,
  userCurrency = 'INR',
} = {}) {
  const target = (userCurrency || 'INR').toUpperCase();

  if (extractionCurrency && typeof extractionCurrency === 'string') {
    const extracted = extractionCurrency.trim().toUpperCase();
    const isRupee = target === 'INR' && /^(₹|RS\.?|RUPEES?)$/.test(extracted);
    if (extracted && extracted !== target && !isRupee) {
      return true;
    }
  }

  if (typeof note === 'string' && note.trim()) {
    for (const { code, regex } of FOREIGN_PATTERNS) {
      if (code !== target && regex.test(note)) {
        return true;
      }
    }
  }

  return false;
}
