// The real client against the real server and the test database. Only AI and storage are fakes.
// Mocked page tests cannot notice when the client and the API disagree; this one does.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { expect as baseExpect, test } from '@playwright/test';

process.env.NODE_ENV = 'test'; // makes the pool use TEST_DATABASE_URL

// Every step waits for a remote database
const expect = baseExpect.configure({ timeout: 20000 });

const email = `e2e-${Date.now()}@example.in`;
const password = 'strong-password-123';
const receipts = new URL('../server/test/fixtures/receipts/', import.meta.url);

let server;
let port;
let pool;

test.describe.configure({ mode: 'serial', timeout: 120000 });

test.beforeAll(async () => {
  const { getPool } = await import('../server/src/db/pool.js');
  pool = getPool();
  server = spawn(process.execPath, ['server/test/e2eServer.js'], {
    env: { ...process.env, NODE_ENV: 'test' },
  });
  port = await new Promise((resolve, reject) => {
    let errors = '';
    server.stderr.on('data', (chunk) => (errors += chunk));
    server.stdout.on('data', (chunk) => {
      const match = String(chunk).match(/PORT=(\d+)/);
      if (match) resolve(match[1]);
    });
    server.on('exit', () => reject(new Error(`The test server stopped. ${errors}`)));
  });
});

test.afterAll(async () => {
  server?.removeAllListeners('exit');
  server?.kill();
  await pool?.query('DELETE FROM users WHERE email = $1', [email]);
  await pool?.end();
});

async function say(page, text) {
  await page.getByLabel('Describe your expense').fill(text);
  await page.getByRole('button', { name: 'Send' }).click();
}

test('sign up, add, review, search, attach, export, suggest, delete', async ({ page }) => {
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    try {
      const response = await route.fetch({
        url: `http://127.0.0.1:${port}${url.pathname}${url.search}`,
      });
      await route.fulfill({ response });
    } catch {
      // The page moved on and cancelled this request
    }
  });
  const nav = page.getByRole('navigation', { name: 'Main navigation' });

  // Home page to a new account
  await page.goto('/');
  await page.getByRole('main').getByRole('link', { name: 'Try it' }).first().click();
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).first().fill(password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/app$/);

  // Quick add lands on the chat with the server's reply
  await page.getByRole('textbox', { name: 'Quick add' }).fill('paid 450 at Tiffin House today');
  await page.getByRole('button', { name: 'Record' }).click();
  await expect(page.getByText('Done ✓ ₹450 at Tiffin House')).toBeVisible();

  // A repeat waits in Review, next to one without an amount and one without a date
  await say(page, 'paid 450 at Tiffin House today');
  await expect(page.getByText('Possible duplicate detected')).toBeVisible();
  await say(page, 'paid the power bill today');
  await expect(page.getByText('How much did you pay for Bright Power?')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Decide later' })).toHaveCount(1);
  await say(page, 'bought a book for 300');
  await expect(page.getByText('When did you pay?')).toBeVisible();

  await nav.getByRole('link', { name: /Review/ }).click();
  const card = (text) => page.locator('.rv-review-card', { hasText: text });
  await expect(page.locator('.rv-review-card')).toHaveCount(3);
  await expect(nav.getByRole('status')).toHaveText('3');
  await expect(card('Tiffin House')).toContainText('Matches another ₹450 entry at Tiffin House');

  await card('Tiffin House').getByRole('button', { name: 'Keep both' }).click();
  await expect(page.getByText('Kept both.')).toBeVisible();
  await card('Bright Power').getByRole('button', { name: 'Enter amount' }).click();
  await page.getByLabel('Amount in rupees').fill('1200');
  await card('Bright Power').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Done ✓ ₹1,200 at Bright Power')).toBeVisible();
  await card('Metro Books').getByRole('button', { name: 'Choose date' }).click();
  await card('Metro Books').getByRole('button', { name: 'Save' }).click(); // today is filled in already
  await expect(page.getByRole('heading', { name: 'All clear' })).toBeVisible();
  await expect(nav.getByRole('status')).toHaveCount(0);

  // Find one, attach a receipt, zoom it, change it
  await nav.getByRole('link', { name: /All expenses/ }).click();
  await expect(page.getByTestId('search-summary')).toHaveText('4 entries · ₹2,400 logged');
  await page.getByRole('searchbox').fill('over 1000');
  await expect(page.getByTestId('search-summary')).toHaveText('1 entry · ₹1,200 logged');
  await page.locator('table').getByRole('button', { name: 'Bright Power' }).click();
  const image = 'receipt-clear.png';
  await page.getByLabel('Choose receipt file').setInputFiles({
    name: image,
    mimeType: 'image/png',
    buffer: fs.readFileSync(new URL(image, receipts)),
  });
  await expect(page.getByRole('img', { name: 'Receipt for Bright Power' })).toBeVisible();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.getByText('125%')).toBeVisible();
  await expect(page.getByText('Receipt photo attached')).toBeVisible();
  await expect(page.getByText('Recorded via chat')).toBeVisible();
  await page.getByRole('button', { name: 'Change' }).click();
  await page.getByLabel('Category').last().selectOption({ label: 'Bills' });
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.locator('table')).toContainText('Bills');

  // The file holds only what the search shows
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download CSV' }).click(),
  ]);
  const csv = fs.readFileSync(await download.path(), 'utf8');
  expect(csv).toContain('Bright Power,Bills,1200.00,INR,LOGGED');
  expect(csv).not.toContain('Tiffin House');

  // Limits reach the budget bars, and the chosen category was learned
  await nav.getByRole('link', { name: /Settings/ }).click();
  await expect(page.getByText('Bright Power · Bills')).toBeVisible();
  await page.getByRole('button', { name: 'Manage categories and limits' }).click();
  await page.getByLabel('Monthly limit for Bills').fill('1000');
  await page.getByLabel('New category name').fill('Pets');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByLabel('Name of Pets')).toBeVisible();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Pets', { exact: true })).toBeVisible();
  await page.getByLabel('Timezone').selectOption('Europe/London');
  await expect(page.getByText('Saved.')).toBeVisible();
  await page.getByLabel('Timezone').selectOption('Asia/Kolkata');
  await nav.getByRole('link', { name: /Budgets/ }).click();
  await expect(page.getByText('₹1,200 / ₹1,000')).toBeVisible();

  // Three days of chai make a suggestion. It is added by a tap and can be undone
  await pool.query(
    `INSERT INTO expenses (user_id, merchant, merchant_key, amount, expense_date, source)
     SELECT u.id, 'Chai Point', 'chai point', 20,
            (now() AT TIME ZONE 'Asia/Kolkata')::date - n, 'text'
     FROM users u, generate_series(1, 3) n WHERE u.email = $1`,
    [email],
  );
  await nav.getByRole('link', { name: /Dashboard/ }).click();
  const suggested = page.getByRole('region', { name: 'Suggested for you' });
  await expect(suggested).toContainText('Chai Point ₹20, logged 3 times in the last 7 days');
  await suggested.getByRole('button', { name: 'Add today' }).click();
  await expect(suggested).toContainText('Done ✓ ₹20 at Chai Point');
  await suggested.getByRole('button', { name: 'Undo' }).click();
  await suggested.getByRole('button', { name: 'Stop suggesting' }).click();
  await expect(suggested).toHaveCount(0);
  await nav.getByRole('link', { name: /Settings/ }).click();
  await expect(page.getByText('Chai Point · usually ₹20 · not suggested')).toBeVisible();
  await page.getByRole('button', { name: 'Suggest Chai Point again' }).click();
  await page.getByRole('button', { name: 'Forget Chai Point' }).click();
  await expect(page.getByText(/Chai Point · usually/)).toHaveCount(0);

  // Several expenses in one message share one date question
  await nav.getByRole('link', { name: /Add expense/ }).click();
  await say(page, 'chai 20 samosa 30 and auto 80');
  await expect(page.getByText('I found 3 expenses.')).toBeVisible();
  await expect(page.getByText('When did you pay for these 3?')).toBeVisible();
  await page.getByRole('button', { name: 'Yesterday' }).click();
  await expect(page.getByText(/Done ✓ ₹(20|30|80) at (chai|samosa|auto)/)).toHaveCount(3);

  // A PDF is read, logged and can be opened again
  await page.getByLabel('Choose receipt file').setInputFiles({
    name: 'invoice.pdf',
    mimeType: 'application/pdf',
    buffer: fs.readFileSync(new URL('invoice.pdf', receipts)),
  });
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Done ✓ ₹225 at Lake Cafe')).toBeVisible();
  await nav.getByRole('link', { name: /All expenses/ }).click();
  await page.getByRole('searchbox').fill('lake cafe');
  await page.locator('table').getByRole('button', { name: 'Lake Cafe' }).click();
  await expect(page.getByRole('link', { name: 'Open PDF' })).toBeVisible();
  await page.keyboard.press('Escape');
  await nav.getByRole('link', { name: /Settings/ }).click();

  // Deleting everything closes the account
  await page.getByRole('button', { name: 'Delete my data' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Your password').fill('wrong-password');
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE');
  await dialog.getByRole('button', { name: 'Delete everything' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('That password is not right.');
  await dialog.getByLabel('Your password').fill(password);
  await dialog.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible();
  const left = await pool.query('SELECT 1 FROM users WHERE email = $1', [email]);
  expect(left.rowCount).toBe(0);
});
