import { expect, test } from '@playwright/test';

async function mockAuthAndAnalytics(page, { reviewCount = 3 } = {}) {
  await page.route('**/api/auth/refresh', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: {
          id: '00000000-0000-0000-0000-000000000001',
          email: 'aarav@example.in',
          displayName: 'Aarav Mehta',
          timezone: 'Asia/Kolkata',
          currency: 'INR',
        },
        accessToken: 'synthetic-test-token',
      }),
    });
  });

  await page.route('**/api/categories', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ categories: [] }),
    });
  });

  await page.route('**/api/analytics/summary*', async (route) => {
    const url = new URL(route.request().url());
    const period = url.searchParams.get('period') || 'this_month';
    const spentByPeriod = {
      this_month: '18420.00',
      past_week: '3200.00',
      past_month: '15000.00',
      all: '42500.00',
    };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        period,
        month: '2026-11',
        spent: spentByPeriod[period] || '18420.00',
        budgetTotal: '25000.00',
        budgetRemaining: '6580.00',
        proofPercent: period === 'past_week' ? 50 : 72,
        entryCount: period === 'past_week' ? 4 : 25,
        reviewCount,
        pending: reviewCount
          ? { amount: '1250.00', count: 2, withoutAmount: 2 }
          : { amount: '0.00', count: 0, withoutAmount: 0 },
        categories: [
          { id: 'c1', name: 'Food', color: '#2A4E34', spent: '6240.00', pending: '1250.00', limit: '7000.00' },
          { id: 'c2', name: 'Shopping', color: '#D9482B', spent: '4870.00', limit: '4000.00' },
          { id: null, name: 'Uncategorized', color: null, spent: '500.00', limit: null },
        ],
        recentEntries: [
          {
            id: 'e1',
            amount: '450.00',
            merchant: 'Tiffin House',
            category: 'Food',
            expenseDate: '2026-11-26',
            hasProof: true,
          },
        ],
      }),
    });
  });

  await page.route('**/api/analytics/trends*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        month: '2026-11',
        daily: [
          { date: '2026-11-01', total: '500.00' },
          { date: '2026-11-15', total: '2000.00' },
          { date: '2026-11-30', total: '1500.00' },
        ],
        monthly: [
          { month: '2026-06', total: '10000.00' },
          { month: '2026-07', total: '12000.00' },
          { month: '2026-08', total: '9500.00' },
          { month: '2026-09', total: '14000.00' },
          { month: '2026-10', total: '16000.00' },
          { month: '2026-11', total: '18420.00', pending: '1250.00' },
        ],
      }),
    });
  });

  await page.route('**/api/analytics/patterns*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        dayOfWeek: [
          { day: 'Mon', total: '2100.00' },
          { day: 'Tue', total: '1760.00' },
          { day: 'Wed', total: '2420.00' },
          { day: 'Thu', total: '1890.00' },
          { day: 'Fri', total: '3450.00' },
          { day: 'Sat', total: '4320.00' },
          { day: 'Sun', total: '2480.00' },
        ],
        timeOfDay: {
          morning: '4120.00',
          afternoon: '5340.00',
          evening: '6780.00',
          night: '1280.00',
          unknown: '900.00',
        },
      }),
    });
  });
}

test.describe('C07 Dashboard and Budgets & trends', () => {
  test('switches period chips, shows review banner, and submits quick add to /app/add', async ({
    page,
  }) => {
    await mockAuthAndAnalytics(page, { reviewCount: 3 });
    let sentBody = null;
    await page.route('**/api/intake/text', async (route) => {
      sentBody = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          kind: 'logged',
          message: 'Done ✓ ₹85 at Metro Auto',
          expense: {
            id: 'exp-quick-1',
            amount: '85.00',
            merchant: 'Metro Auto',
            category: 'Transport',
            expenseDate: '2026-11-26',
            status: 'LOGGED',
          },
          actions: ['undo', 'edit'],
        }),
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/app', { waitUntil: 'networkidle' });

    await expect(page.getByText('3 entries waiting')).toBeVisible();
    await expect(page.getByText('₹18,420')).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Includes ₹1,250 to review. 2 more have no amount yet' }),
    ).toHaveAttribute('href', '/app/review');
    await expect(page.getByText('Tiffin House')).toBeVisible();

    await page.getByRole('button', { name: 'Past week' }).click();
    await expect(page.getByText('₹3,200')).toBeVisible();

    await page.fill('#quick-add-input', 'Auto ₹85 to Metro');
    await page.getByRole('button', { name: 'Record' }).click();
    await expect(page).toHaveURL(/\/app\/add$/);
    await expect(page.getByText('Done ✓ ₹85 at Metro Auto')).toBeVisible();
    await expect(page.getByText('Auto ₹85 to Metro', { exact: true })).toBeVisible();
    expect(sentBody).toEqual({ note: 'Auto ₹85 to Metro' });
  });

  test('hides review banner when reviewCount is 0', async ({ page }) => {
    await mockAuthAndAnalytics(page, { reviewCount: 0 });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/app', { waitUntil: 'networkidle' });

    await expect(page.getByLabel('Review reminder')).toHaveCount(0);
    await expect(page.getByText(/to review/)).toHaveCount(0);
  });

  test('filters budget bars only and renders trends and patterns on /app/analytics', async ({
    page,
  }) => {
    await mockAuthAndAnalytics(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/app/analytics', { waitUntil: 'networkidle' });

    await expect(page.getByRole('heading', { name: 'Analytics', level: 1 })).toBeVisible();
    await expect(page.getByText('Shopping (Over)')).toBeVisible();
    await expect(page.getByText('Highest spending day: Sat (₹4,320).')).toBeVisible();
    await expect(page.getByText('Most spending recorded in evening (₹6,780).')).toBeVisible();

    // Each month's bar is in proportion to its total: 16,000 is 87% of 18,420
    await expect(async () => {
      const heights = await page
        .locator('.rv-vbar')
        .evaluateAll((bars) => bars.map((bar) => bar.getBoundingClientRect().height));
      expect(heights).toHaveLength(6);
      expect(heights[4] / heights[5]).toBeCloseTo(0.87, 1.5);
      expect(heights[3] / heights[5]).toBeCloseTo(0.76, 1.5);
      expect(heights[0] / heights[5]).toBeCloseTo(0.54, 1.5);
    }).toPass({ timeout: 5000 });

    // Yellow dots: the month, the category and the key
    await expect(page.getByRole('img', { name: 'Includes entries to review' })).toHaveCount(2);
    await expect(page.getByText('Includes entries you have not reviewed yet.')).toBeVisible();

    await page.getByRole('button', { name: 'Over budget' }).click();
    await expect(page.getByText('Shopping (Over)')).toBeVisible();
    await expect(page.locator('#cat-budgets-title').locator('..').getByText('Food')).toHaveCount(0);
    // Trends & patterns remain visible
    await expect(page.getByRole('heading', { name: 'Six-month totals' })).toBeVisible();
  });
});
