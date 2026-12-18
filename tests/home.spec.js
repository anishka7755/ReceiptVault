import { expect, test } from '@playwright/test';
import { mockExpensesApi } from './expenses_mocks.js';

async function openSignedOut(page) {
  await page.route('**/api/auth/refresh', (route) =>
    route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }),
  );
  await page.goto('/');
}

test.describe('C11 public home page', () => {
  test('signed out: Try it leads to sign up and Sign in to sign in', async ({ page }) => {
    await openSignedOut(page);
    await expect(page).toHaveTitle('ReceiptVault — Snap it. Send it. Expense recorded.');
    await expect(page.getByRole('link', { name: 'Go to dashboard' })).toHaveCount(0);
    const tryLinks = page.getByRole('link', { name: 'Try it' });
    await expect(tryLinks).toHaveCount(3); // top bar, hero and closing banner
    for (const link of await tryLinks.all()) await expect(link).toHaveAttribute('href', '/signup');
    await page.getByRole('link', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/signin$/);
  });

  test('signed in: Go to dashboard and Sign out', async ({ page }) => {
    await mockExpensesApi(page);
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Go to dashboard' })).toHaveCount(3);
    await expect(page.getByRole('link', { name: 'Try it' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
    await page.reload(); // the mock signs in again
    await page.getByRole('link', { name: 'Go to dashboard' }).first().click();
    await expect(page).toHaveURL(/\/app$/);
  });

  test('the phone menu keeps focus inside and closes every way it should', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await openSignedOut(page);
    const toggle = page.getByRole('button', { name: 'Open navigation menu' });
    const menu = page.getByRole('dialog', { name: 'Menu' });

    await toggle.click();
    await expect(menu.getByRole('button', { name: 'Close navigation menu' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(menu.getByRole('link', { name: 'Sign in' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(menu.getByRole('button')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(toggle).toBeFocused();

    await toggle.click();
    await page.mouse.click(360, 400); // backdrop
    await expect(menu).toBeHidden();

    await toggle.click();
    await menu.getByRole('link', { name: 'Questions' }).click();
    await expect(menu).toBeHidden();
    await expect(page).toHaveURL(/#questions$/);
    await expect(page.getByRole('heading', { name: 'Questions' })).toBeInViewport();
  });

  test('feature buttons switch the preview by click and arrow keys', async ({ page }) => {
    await openSignedOut(page);
    const preview = page.locator('#feature-preview');
    await expect(preview).toContainText('How much did you pay?');
    await page.getByRole('tab', { name: 'Catch repeat receipts' }).click();
    await expect(preview).toContainText('Keep both or Discard');
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('tab', { name: 'Show where money went' })).toBeFocused();
    await expect(preview).toContainText('Over by ₹870');
    await expect(preview).not.toHaveClass(/is-switching/);
  });

  test('the credit is on the home page only', async ({ page }) => {
    await mockExpensesApi(page);
    await page.goto('/');
    await expect(page.locator('.rv-credit')).toHaveText(/Made with.*by Anishka/);
    await page.goto('/app');
    await page.locator('#quick-add-input').waitFor();
    await expect(page.getByText('Anishka')).toHaveCount(0);
  });
});
