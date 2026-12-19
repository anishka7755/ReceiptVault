// A new user on an iPhone (WebKit, touch), with the real client, server and test database.
// Any failed step, page error, server error or sideways scroll fails the test.
import { devices, expect as baseExpect, test, webkit } from '@playwright/test';
import { startClient, startRealServer } from './realApp.js';

const expect = baseExpect.configure({ timeout: 20000 });
const receipts = 'server/test/fixtures/receipts/';
const PHONES = {
  'iPhone 14': devices['iPhone 14'],
  'iPhone SE at 320px': { ...devices['iPhone SE'], viewport: { width: 320, height: 568 } },
};

let server;
let client;
let pool;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  test.setTimeout(120000);
  const { getPool } = await import('../server/src/db/pool.js');
  pool = getPool();
  server = await startRealServer();
  client = await startClient(server.port);
});

test.afterAll(async () => {
  await client?.stop();
  server?.stop();
  await pool?.query("DELETE FROM users WHERE email LIKE 'iphone-%@example.in'");
  await pool?.end();
});

for (const [name, device] of Object.entries(PHONES)) {
  test(`a new user on ${name}`, async () => {
    test.setTimeout(240000);
    const browser = await webkit.launch({ channel: undefined });
    const context = await browser.newContext({ ...device, baseURL: client.url });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const problems = [];
    page.on('pageerror', (err) => problems.push(`Page error: ${err.message}`));
    page.on('response', (res) => res.status() >= 500 && problems.push(`${res.status()} ${res.url()}`));

    const open = async (path) => {
      await page.goto(path);
      await page.locator('h1').first().waitFor();
    };
    const fits = async (label) => {
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(extra, `${label} scrolls sideways`).toBeLessThanOrEqual(0);
    };
    const say = async (text) => {
      await page.locator('#expense-chat-input').fill(text);
      await page.getByRole('button', { name: 'Send' }).click();
    };

    try {
      await test.step('sign up', async () => {
        await open('/');
        await fits('Home');
        await open('/signup');
        await page.locator('button[type=submit]').click();
        await expect(page.getByText(/at least 8|Enter your email/).first()).toBeVisible();
        await page.getByLabel('Email').fill(`iphone-${Date.now()}@example.in`);
        await page.getByLabel('Password').fill('strong-password-123');
        await page.locator('button[type=submit]').click();
        await expect(page).toHaveURL(/\/app$/);
        await expect(page.locator('#quick-add-input')).toBeVisible();
        await fits('Dashboard');
      });

      await test.step('empty pages', async () => {
        for (const path of ['review', 'expenses', 'analytics']) {
          await open(`/app/${path}`);
          await fits(`Empty ${path}`);
        }
      });

      await test.step('add by text, and answer a duplicate', async () => {
        await open('/app/add');
        await say('paid 450 at Tiffin House today');
        await expect(page.getByText('Done ✓ ₹450')).toHaveCount(1);
        await say('paid 450 at Tiffin House today');
        await expect(page.getByText('Did you pay twice?')).toBeVisible();
        await fits('Duplicate question');
        await page.getByRole('button', { name: 'View the earlier entry' }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await fits('Earlier entry');
        await page.getByRole('button', { name: /Close/ }).click();
        await page.getByRole('button', { name: 'keep this new one' }).click();
        await page.getByRole('button', { name: 'Yes, remove' }).click();
        await expect(page.getByText('Kept the new one ✓')).toBeVisible();
      });

      await test.step('several expenses in one message', async () => {
        await say('chai 20 samosa 30 and auto 80');
        await expect(page.getByText('When did you pay for these 3?')).toBeVisible();
        await fits('Shared date question');
        await page.getByRole('button', { name: 'Decide later' }).click();
      });

      await test.step('upload a photo', async () => {
        await page.getByLabel('Choose receipt file').setInputFiles(`${receipts}receipt-clear.png`);
        await page.getByRole('button', { name: 'Send' }).click();
        await expect(page.getByText('Lake Cafe').first()).toBeVisible();
      });

      await test.step('stay signed in after a reload, and review', async () => {
        await page.reload();
        await expect(page.locator('h1')).toHaveText('Add expense');
        await open('/app/review');
        await expect(page.locator('.rv-review-card')).toHaveCount(3);
        await fits('Review');
        await page.getByRole('button', { name: 'Choose date' }).first().click();
        await page.getByRole('button', { name: 'Save' }).click();
        await expect(page.getByText('Done ✓')).toBeVisible();
      });

      await test.step('find, view and change the receipt', async () => {
        await open('/app/expenses');
        await page.getByRole('searchbox').fill('lake');
        await expect(page.getByTestId('search-summary')).toContainText('1 entry');
        await page.getByRole('button', { name: 'View proof' }).filter({ visible: true }).first().click();
        await expect(page.getByRole('img', { name: 'Receipt for Lake Cafe' })).toBeVisible();
        await fits('Receipt viewer');
        await page.getByRole('button', { name: 'Change' }).click();
        await page.getByLabel('Amount (INR)').fill('99.5');
        await page.getByRole('button', { name: 'Save changes' }).click();
        await expect(page.getByText('₹99.50').filter({ visible: true }).first()).toBeVisible();
      });

      await test.step('limits and settings', async () => {
        await open('/app/analytics');
        await page.getByRole('button', { name: 'Set limits' }).click();
        await page.getByLabel('Monthly limit for Food').fill('100');
        await fits('Limits');
        await page.getByRole('button', { name: 'Save changes' }).click();
        await expect(page.getByText('Food (Over)')).toBeVisible();
        await fits('Analytics');
        await open('/app/settings');
        await page.getByRole('switch', { name: 'Remember my habits' }).click();
        await expect(page.getByText('Saved.')).toBeVisible();
        await fits('Settings');
      });

      await test.step('lose the connection', async () => {
        await open('/app/add');
        await context.setOffline(true);
        await say('paid 450 at Tiffin House today');
        await expect(page.getByText(/offline|Could not reach/).first()).toBeVisible();
        await context.setOffline(false);
      });

      await test.step('open an unknown page', async () => {
        await open('/nope');
        await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
        await fits('Page not found');
      });

      expect(problems).toEqual([]);
    } finally {
      await browser.close();
    }
  });
}
