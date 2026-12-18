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
          loggedTotal: '1000450.00',
          interpreted: [],
          closeMatches: [],
          ...answer,
        }),
      )
      .catch(() => {}); // The page cancelled this request
  });
  return requests;
}
