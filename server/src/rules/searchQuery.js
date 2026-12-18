import { addDaysYmd, formatYmd } from './date.js';

const MONTHS = [
  ['january', 'jan'],
  ['february', 'feb'],
  ['march', 'mar'],
  ['april', 'apr'],
  ['may'],
  ['june', 'jun'],
  ['july', 'jul'],
  ['august', 'aug'],
  ['september', 'sept', 'sep'],
  ['october', 'oct'],
  ['november', 'nov'],
  ['december', 'dec'],
];
const MONTH_LABELS = MONTHS.map(([full]) => full[0].toUpperCase() + full.slice(1));

const AMOUNT = '₹?\\d[\\d,]{0,12}(?:\\.\\d{1,2})?';
const MAX_PHRASE_TOKENS = 5;

/** '₹1,250' -> '1250'. Kept as a string so money is never a float. */
function cleanAmount(raw) {
  const plain = raw.replace(/[₹,]/g, '').replace(/^0+(?=\d)/, '');
  return /^\d{1,10}(\.\d{1,2})?$/.test(plain) ? plain : null;
}

/** Indian digit grouping on the string: '1250000.50' -> '12,50,000.50'. */
export function groupIndian(plain) {
  const [whole, fraction] = plain.split('.');
  const grouped =
    whole.length > 3
      ? `${whole.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ',')},${whole.slice(-3)}`
      : whole;
  return fraction ? `${grouped}.${fraction}` : grouped;
}

const rupees = (plain) => `₹${groupIndian(plain)}`;

function compareAmounts(a, b) {
  const paise = (value) => {
    const [whole, fraction = ''] = value.split('.');
    return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  };
  return paise(a) > paise(b) ? 1 : -1;
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function monthIndex(word) {
  const index = MONTHS.findIndex((names) => names.includes(word));
  return index === -1 ? null : index + 1;
}

function monthRange(year, month) {
  return {
    kind: 'date',
    label: `${MONTH_LABELS[month - 1]} ${year}`,
    from: formatYmd(year, month, 1),
    to: formatYmd(year, month, daysInMonth(year, month)),
  };
}

function parseYear(raw) {
  if (!raw) return null;
  return raw.length === 2 ? 2000 + Number(raw) : Number(raw);
}

/** A single day. Without a year it means the latest such day up to today. */
function dayRange(day, month, yearRaw, today) {
  if (month < 1 || month > 12 || day < 1) return null;
  let year = parseYear(yearRaw);
  if (year === null) {
    year = Number(today.slice(0, 4));
    // 29 Feb may need to go back as far as the last leap year.
    for (let tries = 0; tries < 8; tries += 1, year -= 1) {
      if (day <= daysInMonth(year, month) && formatYmd(year, month, day) <= today) break;
    }
  }
  if (day > daysInMonth(year, month)) return null;
  const ymd = formatYmd(year, month, day);
  return {
    kind: 'date',
    label: `${day} ${MONTH_LABELS[month - 1].slice(0, 3)} ${year}`,
    from: ymd,
    to: ymd,
  };
}

function relativeDate(phrase, today) {
  const [year, month, day] = today.split('-').map(Number);
  const weekday = (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7; // Monday = 0
  const monday = addDaysYmd(today, -weekday);
  const yesterday = addDaysYmd(today, -1);
  const lastMonth = month === 1 ? monthRange(year - 1, 12) : monthRange(year, month - 1);

  const ranges = {
    today: ['Today', today, today],
    yesterday: ['Yesterday', yesterday, yesterday],
    'this week': ['This week', monday, addDaysYmd(monday, 6)],
    'last week': ['Last week', addDaysYmd(monday, -7), addDaysYmd(monday, -1)],
    'this month': ['This month', formatYmd(year, month, 1), monthRange(year, month).to],
    'last month': ['Last month', lastMonth.from, lastMonth.to],
  };
  if (!Object.hasOwn(ranges, phrase)) return null;
  const [label, from, to] = ranges[phrase];
  return { kind: 'date', label, from, to };
}

function parseDatePhrase(phrase, today) {
  const relative = relativeDate(phrase, today);
  if (relative) return relative;

  let match = phrase.match(/^(\d{1,2})\/(\d{1,2})(?:\/((?:19|20)\d{2}|\d{2}))?$/);
  if (match) return dayRange(Number(match[1]), Number(match[2]), match[3], today);

  match = phrase.match(/^(\d{1,2}) ([a-z]+)(?: ((?:19|20)\d{2}))?$/);
  if (match) {
    const month = monthIndex(match[2]);
    return month ? dayRange(Number(match[1]), month, match[3], today) : null;
  }

  match = phrase.match(/^([a-z]+)(?: ((?:19|20)\d{2}))?$/);
  const month = match && monthIndex(match[1]);
  if (!month) return null;
  if (match[2]) return monthRange(Number(match[2]), month);
  const [year, currentMonth] = today.split('-').map(Number);
  return monthRange(month <= currentMonth ? year : year - 1, month);
}

function parseAmountPhrase(phrase) {
  let match = phrase.match(new RegExp(`^(?:(?:over|above) |> ?)(${AMOUNT})$`));
  if (match) {
    const value = cleanAmount(match[1]);
    return value && { kind: 'amount', label: `Over ${rupees(value)}`, op: 'gt', value };
  }

  match = phrase.match(new RegExp(`^(?:(?:under|below) |< ?)(${AMOUNT})$`));
  if (match) {
    const value = cleanAmount(match[1]);
    return value && { kind: 'amount', label: `Under ${rupees(value)}`, op: 'lt', value };
  }

  match =
    phrase.match(new RegExp(`^(${AMOUNT}) ?- ?(${AMOUNT})$`)) ||
    phrase.match(new RegExp(`^between (${AMOUNT}) and (${AMOUNT})$`));
  if (match) {
    let min = cleanAmount(match[1]);
    let max = cleanAmount(match[2]);
    if (!min || !max) return null;
    if (compareAmounts(min, max) > 0) [min, max] = [max, min];
    return { kind: 'amount', label: `${rupees(min)} to ${rupees(max)}`, op: 'between', min, max };
  }

  match = phrase.match(new RegExp(`^${AMOUNT}$`));
  if (match) {
    const value = cleanAmount(phrase);
    if (!value) return null;
    const digits = [...new Set([phrase.replace('₹', ''), value, groupIndian(value)])];
    return { kind: 'amount', label: rupees(value), op: 'eq', value, digits };
  }
  return null;
}

const KEYWORDS = {
  'with receipt': { kind: 'proof', label: 'With receipt', value: true },
  'no receipt': { kind: 'proof', label: 'No receipt', value: false },
  review: { kind: 'status', label: 'Needs review', value: 'NEEDS_REVIEW' },
  duplicate: { kind: 'status', label: 'Duplicate', value: 'DUPLICATE_FLAGGED' },
};

function parsePhrase(phrase, { today, categories }) {
  if (Object.hasOwn(KEYWORDS, phrase)) return { ...KEYWORDS[phrase] };
  const parsed = parseDatePhrase(phrase, today) || parseAmountPhrase(phrase);
  if (parsed) return parsed;
  const category = categories.find((c) => c.name.trim().toLowerCase() === phrase);
  if (category) {
    return { kind: 'category', label: category.name, categoryId: category.id, word: phrase };
  }
  return null;
}

/** Split on spaces; a quote that starts a word opens a literal phrase. */
function tokenize(query) {
  const tokens = [];
  for (const match of query.matchAll(/"([^"]*)"?|\S+/g)) {
    tokens.push({
      raw: match[0],
      start: match.index,
      end: match.index + match[0].length,
      quoted: match[1] !== undefined,
      value: (match[1] ?? match[0]).trim(),
    });
  }
  return tokens;
}

/**
 * Turn what the user typed into conditions, in typed order. Pure: no AI, no database.
 * Every item has { kind, text }, where text is the exact slice of the query it came from.
 * Anything that is not understood becomes { kind: 'text', value, quoted }.
 */
export function parseSearchQuery(query, { today, categories = [] }) {
  const source = String(query ?? '');
  const tokens = tokenize(source);
  const items = [];

  for (let i = 0; i < tokens.length; ) {
    if (tokens[i].quoted) {
      const { value, raw } = tokens[i];
      if (value) items.push({ kind: 'text', text: raw, value, quoted: true });
      i += 1;
      continue;
    }

    let found = null;
    let size = 0;
    // Longest phrase first, so "nov 2026" wins over "nov" followed by the amount 2026.
    for (size = Math.min(MAX_PHRASE_TOKENS, tokens.length - i); size > 0; size -= 1) {
      const group = tokens.slice(i, i + size);
      if (group.some((t) => t.quoted)) continue;
      found = parsePhrase(group.map((t) => t.value.toLowerCase()).join(' '), {
        today,
        categories,
      });
      if (found) break;
    }

    if (found) {
      items.push({ ...found, text: source.slice(tokens[i].start, tokens[i + size - 1].end) });
      i += size;
    } else {
      items.push({ kind: 'text', text: tokens[i].raw, value: tokens[i].value, quoted: false });
      i += 1;
    }
  }
  return items;
}
