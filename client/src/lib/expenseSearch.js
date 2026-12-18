import { formatMonthLabel } from './format.js';

const MONTHS_IN_LIST = 12;

const pad2 = (n) => String(n).padStart(2, '0');

/** Today as YYYY-MM-DD in the account's timezone. */
export function todayIn(timezone) {
  const options = { year: 'numeric', month: '2-digit', day: '2-digit' };
  try {
    return new Intl.DateTimeFormat('en-CA', { ...options, timeZone: timezone }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat('en-CA', options).format(new Date());
  }
}

/* ---------- Filter controls ---------- */

export const SHOW_OPTIONS = [
  { value: '', label: 'All entries', api: {} },
  { value: 'with-receipt', label: 'Logged · With receipt', api: { status: 'LOGGED', proof: 'yes' } },
  { value: 'no-receipt', label: 'Logged · No receipt', api: { status: 'LOGGED', proof: 'no' } },
  { value: 'review', label: 'Needs review', api: { status: 'NEEDS_REVIEW' } },
  { value: 'duplicate', label: 'Duplicate', api: { status: 'DUPLICATE_FLAGGED' } },
];

export const SORT_OPTIONS = [
  { value: 'date-desc', label: 'Newest first' },
  { value: 'date-asc', label: 'Oldest first' },
  { value: 'amount-desc', label: 'Highest amount' },
  { value: 'amount-asc', label: 'Lowest amount' },
];
const DEFAULT_SORT = 'date-desc';

/** All dates, this month, last 7 days, then earlier months, in the order the design shows. */
export function dateOptions(today, selected) {
  const [year, month] = today.split('-').map(Number);
  const months = Array.from({ length: MONTHS_IN_LIST }, (_, back) => {
    const index = year * 12 + (month - 1) - back;
    return `${Math.floor(index / 12)}-${pad2((index % 12) + 1)}`;
  });
  if (/^\d{4}-\d{2}$/.test(selected) && !months.includes(selected)) months.push(selected);
  const [current, ...earlier] = months.map((m) => ({ value: m, label: formatMonthLabel(m) }));
  return [
    { value: '', label: 'All dates' },
    current,
    { value: 'last7', label: 'Last 7 days' },
    ...earlier,
  ];
}

function dateRange(value, today) {
  if (value === 'last7') {
    const [y, m, d] = today.split('-').map(Number);
    const start = new Date(Date.UTC(y, m - 1, d - 6));
    return { from: start.toISOString().slice(0, 10), to: today };
  }
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    const [y, m] = value.split('-').map(Number);
    return { from: `${value}-01`, to: `${value}-${new Date(Date.UTC(y, m, 0)).getUTCDate()}` };
  }
  return {};
}

/** The page URL is the only place filters live, so Back and refresh keep them. */
export function readFilters(searchParams) {
  const sort = searchParams.get('sort');
  return {
    q: searchParams.get('q') ?? '',
    dates: searchParams.get('dates') ?? '',
    category: searchParams.get('category') ?? '',
    show: searchParams.get('show') ?? '',
    sort: SORT_OPTIONS.some((o) => o.value === sort) ? sort : DEFAULT_SORT,
    page: Math.max(1, Number.parseInt(searchParams.get('page'), 10) || 1),
  };
}

/** Copy the URL params with changes applied. Any change other than the page goes back to page 1. */
export function changeParams(searchParams, changes) {
  const next = new URLSearchParams(searchParams);
  if (!('page' in changes)) next.delete('page');
  for (const [key, value] of Object.entries(changes)) {
    const isDefault =
      !value || (key === 'sort' && value === DEFAULT_SORT) || (key === 'page' && value === 1);
    if (isDefault) next.delete(key);
    else next.set(key, String(value));
  }
  return next;
}

export function buildExpensesPath(filters, today) {
  const [sort, order] = filters.sort.split('-');
  const params = new URLSearchParams({
    ...(filters.q && { q: filters.q }),
    ...dateRange(filters.dates, today),
    ...(filters.category && { categoryId: filters.category }),
    ...SHOW_OPTIONS.find((o) => o.value === filters.show)?.api,
    sort,
    order,
    page: String(filters.page),
  });
  return `/expenses?${params}`;
}

/** The same search and filters as the page, without paging. */
export function buildExportPath(filters, today) {
  const [, query] = buildExpensesPath(filters, today).split('?');
  return `/export.csv?${query}`;
}

/* ---------- Search words ---------- */

/** Where each understood part sits in the query. Parts arrive in typed order. */
function locateParts(query, interpreted) {
  const spans = [];
  let cursor = 0;
  for (const part of interpreted) {
    let start = query.indexOf(part.text, cursor);
    const startsWord = (at) => at === 0 || /\s/.test(query[at - 1]);
    const endsWord = (at) => at >= query.length || /\s/.test(query[at]);
    while (start !== -1 && !(startsWord(start) && endsWord(start + part.text.length))) {
      start = query.indexOf(part.text, start + 1);
    }
    if (start === -1) continue;
    cursor = start + part.text.length;
    spans.push({ part, start, end: cursor });
  }
  return spans;
}

/** Remove the understood parts that match `shouldRemove` from what the user typed. */
export function removeParts(query, interpreted, shouldRemove) {
  return locateParts(query, interpreted)
    .filter(({ part }) => shouldRemove(part))
    .reverse()
    .reduce((text, { start, end }) => text.slice(0, start) + text.slice(end), query)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Words to highlight in names and notes, and exact amounts such as "450.00". */
export function getHighlights(query, interpreted) {
  const rest = removeParts(query, interpreted, () => true);
  const words = [...rest.matchAll(/"([^"]*)"?|\S+/g)].map((m) => (m[1] ?? m[0]).trim());
  const amounts = [];
  for (const part of interpreted) {
    if (part.kind === 'category') words.push(part.text);
    if (part.kind === 'amount' && /^₹?[\d,]+(\.\d{1,2})?$/.test(part.text)) {
      const plain = part.text.replace(/[₹,]/g, '');
      const [whole, fraction = ''] = plain.split('.');
      words.push(part.text.replace('₹', ''));
      amounts.push(`${whole}.${fraction.padEnd(2, '0')}`);
    }
  }
  return { words: words.filter(Boolean), amounts };
}

/* ---------- Recent searches: per user, in this browser only ---------- */

const RECENT_LIMIT = 5;
const recentKey = (userId) => `rv-recent-searches:${userId}`;

export function getRecentSearches(userId) {
  try {
    const saved = JSON.parse(localStorage.getItem(recentKey(userId)));
    return Array.isArray(saved) ? saved.filter((s) => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

export function saveRecentSearch(userId, query) {
  const text = query.trim();
  const current = getRecentSearches(userId);
  if (text.length < 2) return current;
  const same = text.toLowerCase();
  const next = [text, ...current.filter((s) => s.toLowerCase() !== same)].slice(0, RECENT_LIMIT);
  try {
    localStorage.setItem(recentKey(userId), JSON.stringify(next));
  } catch {
    // Storage can be full or blocked. Search still works without the list.
  }
  return next;
}

export function clearRecentSearches(userId) {
  try {
    localStorage.removeItem(recentKey(userId));
  } catch {
    // Nothing was stored.
  }
}
