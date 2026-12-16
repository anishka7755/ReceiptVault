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

for (const appRoute of ['/app', '/app/add']) {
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
