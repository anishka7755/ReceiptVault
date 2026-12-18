// Shared fake API for the All expenses tests. Synthetic data only.
const json = (body, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

const FOOD = { id: '11111111-1111-4111-8111-111111111111', name: 'Food', color: null };

export function makeExpense(n, changes = {}) {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    amount: '450.00',
    currency: 'INR',
    merchant: 'Tiffin House',
    category: FOOD,
    note: null,
    expenseDate: '2025-11-26',
    hasProof: true,
    status: 'LOGGED',
    ...changes,
  };
}

const ITEMS = [
  makeExpense(1),
  makeExpense(2, {
    merchant: 'Shree Venkateshwara Wholesale Provisions and General Merchants',
    amount: '1000000.00',
    note: 'tiffin boxes for the office',
  }),
  makeExpense(3, { merchant: null, category: null, amount: null, hasProof: false, status: 'NEEDS_REVIEW' }),
  makeExpense(4, { merchant: 'Chai Point', expenseDate: null, status: 'DUPLICATE_FLAGGED' }),
];

const LONG_NAME = 'Shree Venkateshwara Wholesale Provisions and General Merchants';
const held = (n, reason, changes) =>
  makeExpense(n, {
    status: 'NEEDS_REVIEW',
    reviewReason: reason,
    reviewReasons: [reason],
    earlier: null,
    suggestedAmount: null,
    ...changes,
  });
const REVIEW = [
  held(21, 'MISSING_DATE', { merchant: LONG_NAME, expenseDate: null, amount: '1000000.00' }),
  held(22, 'MISSING_AMOUNT', {
    merchant: 'House Rent',
    amount: null,
    note: 'paid rent today',
    hasProof: false,
    suggestedAmount: { value: '12000.00', from: 'usual' },
  }),
  held(23, 'NEAR_DUPLICATE', { status: 'DUPLICATE_FLAGGED', earlier: makeExpense(1) }),
];
const SUGGESTIONS = ['Chai Point', LONG_NAME].map((merchant, i) => ({
  key: `shop-${i}`,
  merchant,
  amount: '20.00',
  category: 'Food',
  reason: 'Logged 4 times in the last 7 days',
}));
const HABITS = [
  { key: 'chai', merchant: 'Chai Point', category: 'Food', usualAmount: '20.00', neverSuggest: false },
  { key: 'long', merchant: LONG_NAME, category: 'Food', usualAmount: '12000.00', neverSuggest: true },
];

/** Returns the list of /api/expenses requests, newest last. */
export async function mockExpensesApi(page, respond = () => ({})) {
  const requests = [];
  await page.route('**/api/auth/refresh', (route) =>
    route.fulfill(
      json({
        user: {
          id: '00000000-0000-0000-0000-000000000001',
          email: 'aarav@example.in',
          displayName: 'Aarav Mehta',
          timezone: 'Asia/Kolkata',
          currency: 'INR',
        },
        accessToken: 'synthetic-test-token',
      }),
    ),
  );
  await page.route('**/api/auth/logout', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/analytics/summary*', (route) =>
    route.fulfill(json({ reviewCount: 2, proofPercent: 72, categories: [], recentEntries: [] })),
  );
  await page.route('**/api/categories', (route) => route.fulfill(json({ categories: [FOOD] })));
  await page.route('**/api/budgets*', (route) =>
    route.fulfill(json({ budgets: [{ id: 'b1', categoryId: FOOD.id, limit: '7000.00' }] })),
  );
  await page.route('**/api/suggestions', (route) =>
    route.fulfill(json({ enabled: true, items: SUGGESTIONS })),
  );
  await page.route('**/api/habits', (route) => route.fulfill(json({ items: HABITS })));
  await page.route('**/api/settings', (route) =>
    route.fulfill(
      json({
        settings: {
          timezone: 'Asia/Kolkata',
          currency: 'INR',
          suggestionsEnabled: true,
          habitsEnabled: true,
        },
      }),
    ),
  );
  await page.route('**/api/expenses/review', (route) =>
    route.fulfill(json({ items: REVIEW, count: REVIEW.length })),
  );
  await page.route(/\/api\/expenses\/[0-9a-f-]{36}$/, (route) =>
    route.fulfill(
      json({
        events: [
          { id: 1, event: 'created', detail: { source: 'text' }, createdAt: '2025-11-26T15:15:00Z' },
          { id: 2, event: 'proof_attached', detail: null, createdAt: '2025-11-26T15:16:00Z' },
        ],
      }),
    ),
  );
  await page.route('**/api/expenses/*/proof', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PNG }),
  );
  await page.route('**/api/expenses?*', async (route) => {
    const params = new URL(route.request().url()).searchParams;
    requests.push(Object.fromEntries(params));
    const answer = await respond(Object.fromEntries(params));
    if (answer.status) return route.fulfill(json(answer.body, answer.status));
    return route
      .fulfill(
        json({
          items: ITEMS,
          total: 45,
          page: Number(params.get('page') || 1),
          pageSize: 20,
          amountTotal: '1000450.00',
          pendingTotal: '0.00',
          interpreted: [],
          closeMatches: [],
          ...answer,
        }),
      )
      .catch(() => {}); // The page cancelled this request
  });
  return requests;
}
