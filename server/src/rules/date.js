import * as chrono from 'chrono-node';

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatYmd(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Get { year, month, day, hour, minute } in the user's timezone without UTC shift.
 */
export function getZonedParts(dateInput = new Date(), timezone = 'Asia/Kolkata') {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour === '24' ? '0' : parts.hour),
    minute: Number(parts.minute),
  };
}

export function addDaysYmd(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** Today as YYYY-MM-DD in the user's timezone (falls back to IST for a bad timezone). */
export function getTodayYmd(timezone, now = new Date()) {
  let parts;
  try {
    parts = getZonedParts(now, timezone);
  } catch {
    parts = getZonedParts(now, 'Asia/Kolkata');
  }
  return formatYmd(parts.year, parts.month, parts.day);
}

function subtractYearsYmd(ymd, years) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y - years, m - 1, d));
  return formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function resolveTimeHint({ timeHint = null, dateText = null } = {}) {
  const hint = typeof timeHint === 'string' ? timeHint.trim() : '';
  const dateLower = typeof dateText === 'string' ? dateText.trim().toLowerCase() : '';

  if (!hint) {
    return dateLower === 'last night' ? '22:00' : null;
  }

  const lower = hint.toLowerCase();
  if (lower === 'morning') return '09:00';
  if (lower === 'afternoon') return '14:00';
  if (lower === 'evening') return '19:00';
  if (lower === 'night' || lower === 'last night') return '22:00';

  const parsed = chrono.en.GB.parse(hint);
  if (parsed.length > 0 && parsed[0].start.isCertain('hour')) {
    const hour = parsed[0].start.get('hour');
    const minute = parsed[0].start.isCertain('minute') ? parsed[0].start.get('minute') : 0;
    return `${pad2(hour)}:${pad2(minute)}`;
  }

  return null;
}

/**
 * Resolve expense_date and date-related review reasons.
 * Returns { expenseDate: 'YYYY-MM-DD' | null, expenseTime: 'HH:MM' | null, reason: 'MISSING_DATE' | 'SUSPICIOUS_DATE' | null }
 */
export function resolveDate({
  dateText = null,
  timeHint = null,
  note = null,
  source = 'text',
  loggedAt = new Date(),
  timezone = 'Asia/Kolkata',
} = {}) {
  const expenseTime = resolveTimeHint({ timeHint, dateText });
  const ref = getZonedParts(loggedAt, timezone);
  const todayYmd = formatYmd(ref.year, ref.month, ref.day);

  if (!dateText || typeof dateText !== 'string' || !dateText.trim()) {
    return { expenseDate: null, expenseTime, reason: 'MISSING_DATE' };
  }

  const trimmed = dateText.trim();
  const lower = trimmed.toLowerCase();

  // For text and voice, date_text must appear in the note (case-insensitive).
  if (source === 'text' || source === 'voice') {
    const noteLower = typeof note === 'string' ? note.toLowerCase() : '';
    if (!noteLower.includes(lower)) {
      return { expenseDate: null, expenseTime, reason: 'MISSING_DATE' };
    }
  }

  // "kal" is ambiguous (yesterday or tomorrow in Hindi) -> treat as missing.
  if (/\bkal\b/i.test(lower)) {
    return { expenseDate: null, expenseTime, reason: 'MISSING_DATE' };
  }

  let expenseDate = null;
  if (lower === 'today' || lower === 'aaj') {
    expenseDate = todayYmd;
  } else if (lower === 'yesterday' || lower === 'last night') {
    expenseDate = addDaysYmd(todayYmd, -1);
  } else {
    const refDate = new Date(Date.UTC(ref.year, ref.month - 1, ref.day, 12, 0, 0));
    const parsed = chrono.en.GB.parse(trimmed, refDate);
    if (parsed.length === 0) {
      return { expenseDate: null, expenseTime, reason: 'MISSING_DATE' };
    }
    const start = parsed[0].start;
    const y = start.get('year');
    const m = start.get('month');
    const d = start.get('day');
    if (y == null || m == null || d == null) {
      return { expenseDate: null, expenseTime, reason: 'MISSING_DATE' };
    }
    expenseDate = formatYmd(y, m, d);
  }

  const maxFuture = addDaysYmd(todayYmd, 1);
  const minPast = subtractYearsYmd(todayYmd, 5);
  if (expenseDate > maxFuture || expenseDate < minPast) {
    return { expenseDate, expenseTime, reason: 'SUSPICIOUS_DATE' };
  }

  return { expenseDate, expenseTime, reason: null };
}
