import { expect, test } from '@playwright/test';
import { makeExpense, mockExpensesApi } from './expenses_mocks.js';

const WIDTHS = [320, 375, 768, 1024, 1280, 1440];
const PUBLIC_ROUTES = ['/', '/signin', '/signup'];

async function checkResponsive(page, route, width) {
  // Measure the page at rest, not halfway through an entrance
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ),
  );
  const hasOverflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth > window.innerWidth;
  });
  expect(hasOverflow, `Horizontal overflow at ${width}px on ${route}`).toBe(false);

  // An icon missing from the small icon font would show its name instead
  const rawIcons = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.querySelectorAll('.material-symbols-outlined')]
      .filter((el) => el.offsetWidth > 0 && el.scrollWidth > el.clientWidth * 1.5)
      .map((el) => el.textContent);
  });
  expect(rawIcons, `Icons shown as text on ${route}. Run scripts/subset-icons.py`).toEqual([]);

  const mainHeading = page.locator('h1').first();
  await expect(mainHeading).toBeVisible();

  if (width <= 375) {
    const smallControls = await page.evaluate(() => {
      const els = [...document.querySelectorAll('a, button, input, select, textarea')];
      return els
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          // Rounded: an entrance animation in progress can report 43.99 for a 44px control.
          const [w, h] = [Math.round(rect.width), Math.round(rect.height)];
          return w > 0 && h > 0 && (w < 44 || h < 44);
        })
        .map((el) => ({
          tag: el.tagName,
          text: el.textContent?.trim(),
          w: Math.round(el.getBoundingClientRect().width),
          h: Math.round(el.getBoundingClientRect().height),
        }));
    });
    expect(smallControls, `Controls under 44px at ${width}px on ${route}`).toEqual([]);
  }
}

for (const route of PUBLIC_ROUTES) {
  for (const width of WIDTHS) {
    test(`${route} is responsive at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(route, { waitUntil: 'networkidle' });
      await checkResponsive(page, route, width);
    });
  }
}

for (const appRoute of ['/app', '/app/add', '/app/analytics']) {
  for (const width of WIDTHS) {
    test(`${appRoute} is responsive at ${width}px`, async ({ page }) => {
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
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            period: 'this_month',
            month: '2026-11',
            spent: '18420.00',
            budgetTotal: '25000.00',
            budgetRemaining: '6580.00',
            proofPercent: 72,
            entryCount: 25,
            reviewCount: 3,
            pending: { amount: '1000000.00', count: 1, withoutAmount: 2 },
            categories: [
              { id: 'c1', name: 'Food', color: '#2A4E34', spent: '6240.00', limit: '7000.00' },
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
              { month: '2026-11', total: '18420.00' },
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

      await page.setViewportSize({ width, height: 800 });
      await page.goto(appRoute, { waitUntil: 'networkidle' });
      await checkResponsive(page, appRoute, width);

      const tabs = page.locator('.rv-tabs');
      await expect(tabs).toBeVisible({ visible: width < 1024 });
      if (width < 1024) {
        await expect(tabs.getByRole('link')).toHaveText([/Home/, /Expenses/, /Add/, /Review/, /Analytics/]);
        await expect(tabs).toBeInViewport({ ratio: 1 });
      }
    });
  }
}

const CHIPS = [
  { kind: 'category', label: 'Food', text: 'food' },
  { kind: 'amount', label: '₹1,00,000 to ₹10,00,000', text: '100000-1000000' },
  { kind: 'date', label: 'September 2026', text: 'sep 2026' },
];

for (const width of WIDTHS) {
  test(`/app/expenses and its open states are responsive at ${width}px`, async ({ page }) => {
    await mockExpensesApi(page, ({ q }) => {
      if (q === 'tifin') {
        return { items: [], total: 0, amountTotal: '0.00', closeMatches: [makeExpense(1)] };
      }
      return q ? { interpreted: CHIPS } : {};
    });
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/app/expenses', { waitUntil: 'networkidle' });
    await checkResponsive(page, '/app/expenses', width);
    await expect(page.getByRole('searchbox')).toBeInViewport();

    // Tables become cards below lg
    await expect(page.locator('table')).toBeVisible({ visible: width >= 1024 });
    const tableFits = await page.evaluate(() => {
      const box = document.querySelector('table').parentElement;
      return box.scrollWidth <= box.clientWidth;
    });
    expect(tableFits, `Table scrolls sideways at ${width}px`).toBe(true);

    await page.getByRole('searchbox').fill('food 100000-1000000 sep 2026');
    await expect(page.getByRole('button', { name: 'Remove Food' })).toBeVisible();
    await checkResponsive(page, '/app/expenses (chips)', width);

    await page.getByRole('searchbox').press('Enter');
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(page.getByText('Recent searches')).toBeVisible();
    await checkResponsive(page, '/app/expenses (recent searches)', width);

    await page.getByRole('searchbox').fill('tifin');
    await expect(page.getByRole('heading', { name: 'Close matches' })).toBeVisible();
    await checkResponsive(page, '/app/expenses (no results)', width);

    await page.getByRole('button', { name: 'View proof' }).first().click();
    await expect(page.getByRole('dialog').getByRole('img')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Close proof viewer' })).toBeInViewport();
    await checkResponsive(page, '/app/expenses (proof open)', width);
  });
}

for (const width of WIDTHS) {
  test(`/app/review, /app/settings and their open states are responsive at ${width}px`, async ({
    page,
  }) => {
    await mockExpensesApi(page);
    await page.setViewportSize({ width, height: 800 });

    await page.goto('/app/review', { waitUntil: 'networkidle' });
    await checkResponsive(page, '/app/review', width);
    await page.getByRole('button', { name: 'Choose date' }).click();
    await page.getByRole('button', { name: 'keep the earlier one' }).click();
    await checkResponsive(page, '/app/review (answering and discarding)', width);
    await page.getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByRole('dialog', { name: 'Fix expense' })).toBeVisible();
    await checkResponsive(page, '/app/review (editing)', width);

    await page.goto('/app/settings', { waitUntil: 'networkidle' });
    await checkResponsive(page, '/app/settings', width);
    await page.getByRole('button', { name: 'Manage categories and limits' }).click();
    await page.getByRole('button', { name: 'Delete Food' }).click();
    await checkResponsive(page, '/app/settings (categories)', width);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Delete my data' }).click();
    await checkResponsive(page, '/app/settings (delete)', width);

    await page.goto('/app/add', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Attach receipt' }).click();
    await expect(page.getByRole('menuitem').first()).toBeInViewport();
    await checkResponsive(page, '/app/add (attach menu)', width);

    await page.goto('/app', { waitUntil: 'networkidle' });
    await expect(page.getByRole('region', { name: 'Suggested for you' })).toBeVisible();
    await checkResponsive(page, '/app (suggestions)', width);

    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.getByRole('link', { name: 'Go to dashboard' }).first()).toBeInViewport();
    await checkResponsive(page, '/ (signed in)', width);
    if (width < 768) {
      await page.getByRole('button', { name: 'Open navigation menu' }).click();
      await checkResponsive(page, '/ (menu open)', width);
    }
  });
}
