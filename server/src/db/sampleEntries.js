import { addDaysYmd, getTodayYmd } from '../rules/date.js';

// Four months of made-up spending for the sample account. Invented shops only.
const DAYS = 120;

// [day of month, shop, category, rupees, how much it varies, note, time, how it was added]
const MONTHLY = [
  [3, 'Lakeview Residency', 'Bills', 14000, 0, 'room rent', '10:05', 'text'],
  [7, 'Fastnet Broadband', 'Bills', 799, 0, 'internet bill', '21:10', 'text'],
  [10, 'Bright Power', 'Bills', 1180, 420, 'electricity bill', '19:40', 'upload'],
  [12, 'Pocketwave Mobile', 'Bills', 299, 0, 'phone recharge', '09:20', 'text'],
  [5, 'Core Fitness Studio', 'Other', 1200, 0, 'gym membership', '07:45', 'upload'],
  [15, 'Skillshed Classes', 'Education', 1499, 0, 'system design course', '20:30', 'text'],
  [18, 'Fabric Lane', 'Shopping', 1350, 900, 'clothes', '17:15', 'upload'],
  [24, 'Corner Electronics', 'Shopping', 650, 1400, 'headphones and cables', '18:20', 'upload'],
  [21, 'Metro Bookstore', 'Education', 380, 350, 'books', '16:10', 'upload'],
  [26, 'Wellness Pharmacy', 'Other', 160, 260, 'medicines', '20:05', 'text'],
];

// [chance on that day, shop, category, lowest, spread, note, time, how it was added]
const WEEKDAY = [
  [0.75, 'Tiffin House', 'Food', 110, 90, 'lunch', '13:15', 'text'],
  [0.55, 'City Metro', 'Transport', 30, 35, 'metro to office', '09:05', 'text'],
  [0.35, 'Metro Auto', 'Transport', 60, 110, 'auto back home', '19:25', 'voice'],
  [0.12, 'Noodle Lane', 'Food', 240, 220, 'dinner order', '21:05', 'text'],
];
const WEEKEND = [
  [0.6, 'Spice Courtyard', 'Food', 480, 700, 'dinner with friends', '20:45', 'upload'],
  [0.45, 'City Cabs', 'Transport', 180, 260, 'cab', '22:35', 'text'],
  [0.3, 'Starlight Cinema', 'Other', 280, 220, 'movie tickets', '18:30', 'text'],
  [0.35, 'Idli Corner', 'Food', 90, 110, 'breakfast', '09:30', 'voice'],
];

export const SAMPLE_LIMITS = {
  Food: '8000',
  Transport: '3000',
  Shopping: '4000',
  Bills: '18000',
  Education: '2500',
  Other: '2500',
};

/** Small repeatable generator, so every run on one day gives the same entries. */
function createRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

/** The same payment a day apart would be a suspected duplicate, so its amount moves a little. */
function avoidRepeat(entries, entry) {
  const dayBefore = addDaysYmd(entry.date, -1);
  const repeats = (amount) =>
    entries.some(
      (e) =>
        e.merchant === entry.merchant &&
        e.amount === amount &&
        (e.date === entry.date || e.date === dayBefore),
    );
  let { amount } = entry;
  while (repeats(amount)) amount += 5;
  return { ...entry, amount };
}

/** Everything the sample account holds, oldest first, ending yesterday. */
export function buildSampleEntries(now = new Date(), timezone = 'Asia/Kolkata') {
  const today = getTodayYmd(timezone, now);
  const random = createRandom(20261219);
  const entries = [];
  const add = (date, [merchant, category, low, spread, note, time, source]) => {
    const amount = low + Math.round((random() * spread) / 5) * 5;
    const status = 'LOGGED';
    const entry = { date, merchant, category, amount, note, time, source, status, reason: null };
    entries.push(avoidRepeat(entries, entry));
  };

  for (let daysAgo = DAYS; daysAgo >= 1; daysAgo -= 1) {
    const date = addDaysYmd(today, -daysAgo);
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const dayOfMonth = Number(date.slice(8, 10));

    for (const [day, ...shop] of MONTHLY) if (day === dayOfMonth) add(date, shop);
    for (const [chance, ...shop] of weekday % 6 === 0 ? WEEKEND : WEEKDAY) {
      if (random() < chance) add(date, shop);
    }
    if (weekday === 0) {
      add(date, ['Green Basket Grocery', 'Food', 420, 520, 'weekly groceries', '11:20', 'upload']);
    }
    // Every second day, so the app suggests it and no two look like duplicates
    if (daysAgo % 2 === 1) add(date, ['Chai Point', 'Food', 20, 0, 'evening chai', '17:30', 'text']);
  }
  return [...entries, ...buildReviewEntries(addDaysYmd(today, -1), entries)];
}

/** One of each question, so the Review page has something to show. */
function buildReviewEntries(date, entries) {
  const base = { category: 'Other', note: null, time: null, source: 'text' };
  const lunch = entries.findLast((entry) => entry.merchant === 'Tiffin House');
  return [
    { ...base, date, merchant: 'Quick Repairs', note: 'paid for cycle repair yesterday', amount: null, status: 'NEEDS_REVIEW', reason: 'MISSING_AMOUNT' },
    { ...base, date: null, merchant: 'Paper Trail Stationers', category: 'Education', note: 'notebooks 240', amount: 240, status: 'NEEDS_REVIEW', reason: 'MISSING_DATE' },
    { ...lunch, status: 'DUPLICATE_FLAGGED', reason: 'NEAR_DUPLICATE' },
  ];
}
