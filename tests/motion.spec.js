import { expect, test } from '@playwright/test';

test.describe('MOTION.md checks for C02', () => {
  test('reducedMotion no-preference plays rv-rise-fade (700ms) and rv-drawer-slide (200ms)', async ({
    browser,
  }) => {
    const context = await browser.newContext({ reducedMotion: 'no-preference' });
    const page = await context.newPage();

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/signin', { waitUntil: 'networkidle' });

    const signInAnims = await page.evaluate(() =>
      document.getAnimations().map((a) => ({
        name: a.animationName,
        duration: a.effect?.getComputedTiming().duration,
      })),
    );
    expect(signInAnims).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'rv-rise-fade', duration: 700 }),
      ]),
    );

    await page.route('**/api/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: '00000000-0000-0000-0000-000000000001',
            email: 'aarav@example.in',
            displayName: 'Aarav Mehta',
          },
          accessToken: 'synthetic-test-token',
        }),
      });
    });

    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/app', { waitUntil: 'networkidle' });
    await page.click('#mobile-menu-toggle');

    const drawerAnims = await page.evaluate(() =>
      document.getAnimations().map((a) => ({
        name: a.animationName,
        duration: a.effect?.getComputedTiming().duration,
      })),
    );
    expect(drawerAnims).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'rv-drawer-slide', duration: 200 }),
      ]),
    );

    await context.close();
  });

  test('reducedMotion reduce disables CSS animations', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/signin', { waitUntil: 'networkidle' });

    const anims = await page.evaluate(() =>
      document.getAnimations().map((a) => a.animationName),
    );
    expect(anims).toEqual([]);

    await context.close();
  });
});
