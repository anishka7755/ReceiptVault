import { expect, test } from '@playwright/test';
import { mockExpensesApi } from './expenses_mocks.js';

test.describe('C12 server asleep and wrong addresses', () => {
  test('a sleeping server shows a waiting screen, then opens by itself', async ({ page }) => {
    await mockExpensesApi(page);
    let awake = false;
    await page.route('**/api/auth/refresh', (route) =>
      awake ? route.fallback() : route.fulfill({ status: 502, body: 'Bad gateway' }),
    );
    await page.goto('/app/expenses');
    await expect(page.getByText('Waking up the server.')).toBeVisible();
    awake = true;
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('All expenses', {
      timeout: 15000,
    });
    await expect(page).toHaveTitle(/All expenses/);
  });

  test('unknown addresses say so and lead back', async ({ page }) => {
    await mockExpensesApi(page);
    await page.goto('/app/nope');
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await page.getByRole('link', { name: 'Go to Dashboard' }).click();
    await expect(page).toHaveURL(/\/app$/);
    await page.goto('/nope');
    await page.getByRole('link', { name: 'Go to the home page' }).click();
    await expect(page).toHaveURL(/:\d+\/$/);
  });
});

