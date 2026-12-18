import { expect, test } from '@playwright/test';

const WIDTHS = [320, 375, 768, 1024, 1280, 1440];
const PUBLIC_ROUTES = ['/', '/signin', '/signup'];

async function checkResponsive(page, route, width) {
  const hasOverflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth > window.innerWidth;
  });
  expect(hasOverflow, `Horizontal overflow at ${width}px on ${route}`).toBe(false);

  const mainHeading = page.locator('h1').first();
  await expect(mainHeading).toBeVisible();

  if (width <= 375) {
    const smallControls = await page.evaluate(() => {
      const els = [...document.querySelectorAll('a, button, input, select, textarea')];
      return els
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && (rect.width < 44 || rect.height < 44);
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

for (const appRoute of ['/app', '/app/add', '/app/budgets']) {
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
          body: JSON.stringify({ items: [] }),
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

      if (appRoute === '/app' && width <= 375) {
        await page.click('#mobile-menu-toggle');
        await expect(page.locator('#app-sidebar')).toBeVisible();
        await checkResponsive(page, '/app (drawer open)', width);
        await page.keyboard.press('Escape');
        await expect(page.locator('#app-sidebar')).toBeHidden();
      }
    });
  }
}
