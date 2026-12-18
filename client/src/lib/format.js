const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const inrDecimalFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatINR(value) {
  const str = String(value ?? '0').trim();
  const num = Number(str);
  if (!Number.isFinite(num)) return '₹0';
  const hasFraction = /\.\d*[1-9]/.test(str);
  return hasFraction ? inrDecimalFormatter.format(num) : inrWholeFormatter.format(num);
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function formatShortDate(isoDate) {
  if (!isoDate) return '—';
  const [, m, d] = String(isoDate).split('-').map(Number);
  if (!m || !d) return isoDate;
  return `${d} ${SHORT_MONTHS[m - 1] || m}`;
}

export function formatFullDate(isoDate) {
  if (!isoDate) return '—';
  return `${formatShortDate(isoDate)} ${String(isoDate).slice(0, 4)}`;
}

/** "26 Nov, 8:45 PM" in the account's timezone. */
export function formatMoment(instant, timeZone) {
  const options = { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true };
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { ...options, timeZone })
      .formatToParts(new Date(instant))
      .map((part) => [part.type, part.value]),
  );
  return `${parts.day} ${parts.month}, ${parts.hour}:${parts.minute} ${parts.dayPeriod}`;
}

export function formatMonthLabel(yyyyMm) {
  if (!yyyyMm) return '';
  const [y, m] = String(yyyyMm).split('-').map(Number);
  if (!y || !m) return yyyyMm;
  return `${FULL_MONTHS[m - 1] || m} ${y}`;
}

export function formatShortMonth(yyyyMm) {
  if (!yyyyMm) return '';
  const [, m] = String(yyyyMm).split('-').map(Number);
  if (!m) return yyyyMm;
  return SHORT_MONTHS[m - 1] || yyyyMm;
}

export function getCategoryIcon(name) {
  const key = String(name || '').toLowerCase();
  if (key === 'food') return 'restaurant';
  if (key === 'transport') return 'directions_car';
  if (key === 'shopping') return 'shopping_bag';
  if (key === 'bills') return 'bolt';
  if (key === 'education') return 'school';
  if (key === 'other') return 'category';
  if (key === 'uncategorized') return 'help_outline';
  return 'label';
}
