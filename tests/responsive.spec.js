import { expect, test } from '@playwright/test';

const WIDTHS = [320, 375, 768, 1024, 1280, 1440];
const ROUTES = ['/', '/signin', '/signup', '/app'];

for (const route of ROUTES) {
  for (const width of WIDTHS) {
    test(`${route} is responsive at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(route, { waitUntil: 'networkidle' });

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
    });
  }
}
