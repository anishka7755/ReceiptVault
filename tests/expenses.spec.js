import { expect, test } from '@playwright/test';
import { makeExpense, mockExpensesApi } from './expenses_mocks.js';

const search = (page) => page.getByRole('searchbox', { name: 'Search' });
const chips = (page) => page.getByRole('list', { name: 'What your search means' });

function understand(params) {
  const interpreted = [];
  if (/food/i.test(params.q ?? '')) interpreted.push({ kind: 'category', label: 'Food', text: 'food' });
  if (/over 500/.test(params.q ?? '')) {
    interpreted.push({ kind: 'amount', label: 'Over ₹500', text: 'over 500' });
  }
  if (/last month/.test(params.q ?? '')) {
    interpreted.push({ kind: 'date', label: 'Last month', text: 'last month' });
  }
  return { interpreted };
}

test.describe('C08 All expenses', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('searches after a pause, keeps the URL, highlights and shows totals', async ({ page }) => {
    const requests = await mockExpensesApi(page);
    await page.clock.install();
    await page.goto('/app/expenses');
    await expect(page.getByTestId('search-summary')).toHaveText('45 entries · ₹10,00,450 in total');

    const before = requests.length;
    // A stopped clock makes the pause exact, however slow the machine is
    await page.clock.pauseAt(Date.now() + 60000);
    await search(page).pressSequentially('tiffin');
    await page.clock.runFor(240);
    expect(requests).toHaveLength(before);
    await page.clock.runFor(20);
    await page.clock.resume();
    await expect(page).toHaveURL(/q=tiffin/);
    await expect(page.locator('table mark').first()).toHaveText('Tiffin');
    await expect(page.locator('table')).toContainText('tiffin boxes for the office');
    expect(requests.slice(before).map((r) => r.q)).toEqual(['tiffin']);

    await page.reload();
    await expect(search(page)).toHaveValue('tiffin');

    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(page).not.toHaveURL(/q=/);
    await expect(search(page)).toBeFocused();
  });

  test('a slow older search never replaces a newer one', async ({ page }) => {
    await mockExpensesApi(page, async ({ q }) => {
      if (q === 'slow') await new Promise((resolve) => setTimeout(resolve, 1200));
      return q ? { items: [makeExpense(9, { merchant: `Result ${q}` })], total: 1 } : {};
    });
    await page.goto('/app/expenses');
    await search(page).fill('slow');
    await expect(page).toHaveURL(/q=slow/);
    await search(page).fill('quick');
    await expect(page.locator('table')).toContainText('Result quick');
    await page.waitForTimeout(1300);
    await expect(page.locator('table')).toContainText('Result quick');
  });

  test('removing a chip removes only its words', async ({ page }) => {
    await mockExpensesApi(page, understand);
    await page.goto('/app/expenses?q=food+chai+over+500+foodhall');
    await expect(chips(page).getByRole('button')).toHaveText([/Food/, /Over ₹500/]);
    await page.getByRole('button', { name: 'Remove Food' }).click();
    await expect(search(page)).toHaveValue('chai over 500 foodhall');
    await page.getByRole('button', { name: 'Remove Over ₹500' }).click();
    await expect(search(page)).toHaveValue('chai foodhall');
  });

  test('filters, sort and pages reach the API, and Back restores them', async ({ page }) => {
    const requests = await mockExpensesApi(page);
    await page.goto('/app/expenses');
    await expect(page.getByText('Page 1 of 3')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous' })).toBeDisabled();

    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('Page 2 of 3')).toBeVisible();

    await page.getByLabel('Status & receipt').selectOption({ label: 'Logged · With receipt' });
    await expect(page.getByText('Page 1 of 3')).toBeVisible();
    await page.getByLabel('Dates').selectOption('last7');
    await page.getByLabel('Category').selectOption({ label: 'Food' });
    await page.getByRole('button', { name: 'Amount' }).click();
    await expect.poll(() => requests.at(-1)).toMatchObject({
      status: 'LOGGED',
      proof: 'yes',
      categoryId: '11111111-1111-4111-8111-111111111111',
      sort: 'amount',
      order: 'desc',
      page: '1',
    });
    const { from, to } = requests.at(-1);
    expect((Date.parse(to) - Date.parse(from)) / 86400000).toBe(6);
    await expect(page.getByRole('columnheader', { name: 'Amount' })).toHaveAttribute(
      'aria-sort',
      'descending',
    );

    await page.goBack();
    await expect.poll(() => requests.at(-1).sort).toBe('date');
    await expect(page.getByLabel('Category')).toHaveValue(/1111/);
  });

  test('"/" focuses the search box', async ({ page }) => {
    await mockExpensesApi(page);
    await page.goto('/app/expenses');
    await expect(page.getByText('Page 1 of 3')).toBeVisible();
    await page.keyboard.press('/');
    await expect(search(page)).toBeFocused();
    await expect(search(page)).toHaveValue('');
  });

  test('phones keep dates, sorting and filters in view above the list', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    const requests = await mockExpensesApi(page);
    await page.goto('/app/expenses');
    for (const label of ['Dates', 'Sort by', 'Category', 'Status & receipt']) {
      await expect(page.getByLabel(label)).toBeInViewport();
    }
    await expect(page.getByRole('button', { name: 'Open Tiffin House' })).toBeInViewport();
    await page.getByLabel('Sort by').selectOption('amount-desc');
    await expect.poll(() => requests.at(-1).sort).toBe('amount');
    await expect(page.getByRole('button', { name: /CSV|Filters/ })).toHaveCount(0);
  });

  test('remembers five recent searches and clears them at sign out', async ({ page }) => {
    await mockExpensesApi(page);
    await page.goto('/app/expenses');
    for (const words of ['one', 'two', 'three', 'four', 'five', 'six']) {
      await search(page).fill(words);
      await search(page).press('Enter');
    }
    await page.getByRole('button', { name: 'Clear search' }).click();
    const recent = page.getByText('Recent searches').locator('..').getByRole('button');
    await expect(recent).toHaveCount(5);
    await expect(recent.first()).toContainText('six');
    await recent.filter({ hasText: 'two' }).click();
    await expect(search(page)).toHaveValue('two');
    await expect(page).toHaveURL(/q=two/);

    const saved = () =>
      page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('rv-recent')));
    expect(await saved()).toHaveLength(1);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/signin/);
    expect(await saved()).toEqual([]);
  });

  test('no results offers ways out and close matches', async ({ page }) => {
    await mockExpensesApi(page, (params) =>
      params.from || /last month/.test(params.q ?? '')
        ? {
            ...understand(params),
            items: [],
            total: 0,
            amountTotal: '0.00',
            closeMatches: [makeExpense(1)],
          }
        : {},
    );
    await page.goto('/app/expenses?q=tifin+last+month&dates=2025-10&show=review');
    await expect(page.getByText('No entries match “tifin last month”')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Close matches' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Clear filters' })).toBeVisible();
    await page.getByRole('button', { name: 'Search all dates' }).click();
    await expect(search(page)).toHaveValue('tifin');
    await expect(page).not.toHaveURL(/dates=/);
    await expect(page).toHaveURL(/show=review/);
    await expect(page.getByText('Page 1 of 3')).toBeVisible();
  });

  test('new accounts see an empty state', async ({ page }) => {
    await mockExpensesApi(page, () => ({ items: [], total: 0, amountTotal: '0.00' }));
    await page.goto('/app/expenses');
    await expect(page.getByRole('heading', { name: 'No expenses yet' })).toBeVisible();
  });

  test('shows a plain error and recovers', async ({ page }) => {
    let failing = true;
    await mockExpensesApi(page, () =>
      failing
        ? { status: 500, body: { error: { code: 'INTERNAL', message: 'Something went wrong.', fields: {} } } }
        : {},
    );
    await page.goto('/app/expenses');
    await expect(page.getByRole('alert')).toContainText('Something went wrong.');
    failing = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('Page 1 of 3')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('opens the proof in one tap and returns focus on Escape', async ({ page }) => {
    await mockExpensesApi(page);
    await page.goto('/app/expenses');
    const open = page.getByRole('button', { name: 'View proof' }).first();
    await open.click();
    const dialog = page.getByRole('dialog', { name: 'Receipt proof · Tiffin House' });
    await expect(dialog.getByRole('img', { name: 'Receipt for Tiffin House' })).toBeVisible();
    await expect(dialog).toContainText('₹450 · Food · 26 Nov 2025');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(open).toBeFocused();
  });
});
