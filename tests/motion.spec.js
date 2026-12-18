import { expect, test } from '@playwright/test';
import { mockExpensesApi } from './expenses_mocks.js';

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

test.describe('MOTION.md checks for C06 (/app/add)', () => {
  test('reducedMotion no-preference plays rv-rise-fade, rv-msg-slide and rv-dot-pulse', async ({
    browser,
  }) => {
    const context = await browser.newContext({ reducedMotion: 'no-preference' });
    const page = await context.newPage();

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

    await page.route('**/api/categories', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ categories: [] }),
      });
    });

    await page.route('**/api/intake/text', async (route) => {
      await new Promise((r) => setTimeout(r, 300));
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          kind: 'logged',
          message: 'Done ✓ ₹90 at Chai Point',
          expense: { id: 'exp-m1', amount: '90.00', status: 'LOGGED' },
          actions: ['undo', 'edit'],
        }),
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/app/add', { waitUntil: 'networkidle' });
    await page.fill('#expense-chat-input', 'chai 90');
    await page.click('button[type="submit"]');

    const anims = await page.evaluate(() =>
      document.getAnimations().map((a) => ({
        name: a.animationName,
        duration: a.effect?.getComputedTiming().duration,
      })),
    );
    expect(anims).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'rv-msg-slide', duration: 350 }),
        expect.objectContaining({ name: 'rv-dot-pulse', duration: 1200 }),
      ]),
    );

    await context.close();
  });
});

test.describe('MOTION.md checks for C07 (/app and /app/budgets)', () => {
  test('reducedMotion no-preference plays rv-rise-fade (700ms), rv-bar-grow (1600ms), and rv-vbar-grow (1600ms)', async ({
    browser,
  }) => {
    const context = await browser.newContext({ reducedMotion: 'no-preference' });
    const page = await context.newPage();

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
          categories: [{ id: 'c1', name: 'Food', spent: '6240.00', limit: '7000.00' }],
          recentEntries: [],
        }),
      });
    });

    await page.route('**/api/analytics/trends*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          month: '2026-11',
          daily: [{ date: '2026-11-01', total: '500.00' }],
          monthly: [
            { month: '2026-06', total: '1000.00' },
            { month: '2026-07', total: '2000.00' },
            { month: '2026-08', total: '1500.00' },
            { month: '2026-09', total: '3000.00' },
            { month: '2026-10', total: '2500.00' },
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
            { day: 'Mon', total: '500.00' },
            { day: 'Tue', total: '0.00' },
            { day: 'Wed', total: '0.00' },
            { day: 'Thu', total: '0.00' },
            { day: 'Fri', total: '0.00' },
            { day: 'Sat', total: '0.00' },
            { day: 'Sun', total: '0.00' },
          ],
          timeOfDay: {
            morning: '500.00',
            afternoon: '0.00',
            evening: '0.00',
            night: '0.00',
            unknown: '0.00',
          },
        }),
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/app', { waitUntil: 'networkidle' });

    const dashAnims = await page.evaluate(() =>
      document.getAnimations().map((a) => ({
        name: a.animationName,
        duration: a.effect?.getComputedTiming().duration,
      })),
    );
    expect(dashAnims).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'rv-rise-fade', duration: 700 }),
        expect.objectContaining({ name: 'rv-bar-grow', duration: 1600 }),
      ]),
    );

    await page.goto('/app/budgets', { waitUntil: 'networkidle' });
    const budAnims = await page.evaluate(() =>
      document.getAnimations().map((a) => ({
        name: a.animationName,
        duration: a.effect?.getComputedTiming().duration,
      })),
    );
    expect(budAnims).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'rv-rise-fade', duration: 700 }),
        expect.objectContaining({ name: 'rv-bar-grow', duration: 1600 }),
        expect.objectContaining({ name: 'rv-vbar-grow', duration: 1600 }),
      ]),
    );

    await context.close();
  });
});

test.describe('MOTION.md checks for C08 (/app/expenses)', () => {
  const animations = (page) =>
    page.evaluate(() =>
      document.getAnimations().map((a) => ({
        name: a.animationName,
        duration: a.effect?.getComputedTiming().duration,
        delay: a.effect?.getComputedTiming().delay,
      })),
    );

  test('sections rise once on opening and never again while searching', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'no-preference' });
    const page = await context.newPage();
    await mockExpensesApi(page);
    await page.addInitScript(() => {
      window.risen = 0;
      document.addEventListener('animationstart', (e) => {
        if (e.animationName === 'rv-rise-fade') window.risen += 1;
      });
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/app/expenses');
    await page.locator('#search-expenses').waitFor();
    const opening = await animations(page);
    for (const delay of [0, 150, 300]) {
      expect(opening).toContainEqual({ name: 'rv-rise-fade', duration: 700, delay });
    }

    await page.waitForTimeout(1200);
    const risen = await page.evaluate(() => window.risen);
    await page.fill('#search-expenses', 'chai');
    await expect(page).toHaveURL(/q=chai/);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.risen)).toBe(risen);
    await context.close();
  });

  test('reduced motion turns it off', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    await mockExpensesApi(page);
    await page.goto('/app/expenses', { waitUntil: 'networkidle' });
    expect((await animations(page)).map((a) => a.name)).toEqual([]);
    await context.close();
  });
});

test.describe('MOTION.md checks for C09 to C11', () => {
  const animations = (page) =>
    page.evaluate(() =>
      document.getAnimations().map((a) => ({
        name: a.animationName,
        duration: a.effect?.getComputedTiming().duration,
        delay: a.effect?.getComputedTiming().delay,
      })),
    );

  test('review and settings rise with the app timings', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'no-preference' });
    const page = await context.newPage();
    await mockExpensesApi(page);
    for (const [route, delays] of [
      ['/app/review', [0, 150]],
      ['/app/settings', [0, 150, 300]],
    ]) {
      await page.goto(route);
      await page.locator(route === '/app/review' ? '.rv-review-card' : '#prefs-heading').first().waitFor();
      const running = await animations(page);
      for (const delay of delays) {
        expect(running).toContainEqual({ name: 'rv-rise-fade', duration: 700, delay });
      }
    }
    await context.close();
  });

  test('home page uses its own timings, and they do not leak into the app', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'no-preference' });
    const page = await context.newPage();
    await mockExpensesApi(page);
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/');
    await page.locator('h1').waitFor();
    const home = await animations(page);
    for (const delay of [0, 180, 360]) {
      expect(home).toContainEqual({ name: 'rv-home-rise-fade', duration: 1050, delay });
    }
    expect(home).toContainEqual({ name: 'rv-float', duration: 4800, delay: 0 });
    expect(home).toContainEqual({ name: 'rv-float', duration: 5600, delay: 800 });

    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    expect(await animations(page)).toContainEqual({ name: 'rv-drawer-slide', duration: 200, delay: 0 });
    await page.keyboard.press('Escape');

    await page.getByRole('link', { name: 'Go to dashboard' }).first().click();
    await page.getByLabel('Period').or(page.locator('#quick-add-input')).first().waitFor();
    const names = (await animations(page)).map((a) => a.name);
    expect(names).toContain('rv-rise-fade');
    expect(names).not.toContain('rv-home-rise-fade');
    await context.close();
  });

  test('reduced motion turns the home page off', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto('/', { waitUntil: 'networkidle' });
    expect(await animations(page)).toEqual([]);
    await context.close();
  });
});
