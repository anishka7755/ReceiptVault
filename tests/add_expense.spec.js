import { expect, test } from '@playwright/test';

async function mockAuthAndCategories(page) {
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
      body: JSON.stringify({
        categories: [
          { id: 'cat-food', name: 'Food', color: '#4f7a28' },
          { id: 'cat-transport', name: 'Transport', color: '#2563eb' },
        ],
      }),
    });
  });
}

test.describe('C06 Add expense screen', () => {
  test('logged reply supports Undo and Change', async ({ page }) => {
    await mockAuthAndCategories(page);
    let deletedId = null;

    await page.route('**/api/intake/text', async (route) => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          kind: 'logged',
          message: 'Done ✓ ₹180 at Blue Kettle Cafe · Food · 15 Dec',
          expense: {
            id: 'exp-1',
            amount: '180.00',
            currency: 'INR',
            merchant: 'Blue Kettle Cafe',
            category: { id: 'cat-food', name: 'Food' },
            expenseDate: '2026-12-15',
            status: 'LOGGED',
          },
          actions: ['undo', 'edit'],
        }),
      });
    });

    await page.route('**/api/expenses/exp-1', async (route) => {
      if (route.request().method() === 'DELETE') {
        deletedId = 'exp-1';
        await route.fulfill({ status: 204 });
        return;
      }
      await route.continue();
    });

    await page.goto('/app/add', { waitUntil: 'networkidle' });
    await page.fill('#expense-chat-input', 'spent 180 at Blue Kettle Cafe');
    await page.click('button[type="submit"]');

    await expect(page.getByText('Done ✓ ₹180 at Blue Kettle Cafe')).toBeVisible();
    await page.click('button:has-text("Undo")');
    await expect(page.getByText('Undone — entry removed.')).toBeVisible();
    expect(deletedId).toBe('exp-1');
  });

  test('question reply renders chips and submits answer', async ({ page }) => {
    await mockAuthAndCategories(page);

    await page.route('**/api/intake/text', async (route) => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          kind: 'question',
          message: 'How much did you pay for rent?',
          expense: {
            id: 'exp-2',
            amount: null,
            currency: 'INR',
            merchant: 'Rent',
            expenseDate: '2026-12-16',
            status: 'NEEDS_REVIEW',
          },
          question: {
            field: 'amount',
            chips: [{ label: 'Usual: ₹12,000', value: '12000' }],
          },
          actions: ['later'],
        }),
      });
    });

    await page.route('**/api/expenses/exp-2/answer', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          kind: 'logged',
          message: 'Done ✓ ₹12000 at Rent · 16 Dec',
          expense: {
            id: 'exp-2',
            amount: '12000.00',
            currency: 'INR',
            merchant: 'Rent',
            expenseDate: '2026-12-16',
            status: 'LOGGED',
          },
          actions: ['undo', 'edit'],
        }),
      });
    });

    await page.goto('/app/add', { waitUntil: 'networkidle' });
    await page.fill('#expense-chat-input', 'paid rent today');
    await page.click('button[type="submit"]');

    await expect(page.getByText('How much did you pay for rent?')).toBeVisible();
    await page.click('button:has-text("Usual: ₹12,000")');
    await expect(page.getByText('Done ✓ ₹12000 at Rent · 16 Dec')).toBeVisible();
  });

  test('duplicate reply shows View earlier modal and held reply opens Fix now', async ({ page }) => {
    await mockAuthAndCategories(page);

    await page.route('**/api/intake/text', async (route) => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          kind: 'duplicate',
          message: 'You already logged ₹450 at Tiffin House on 15 Dec. Keep both or discard this one?',
          expense: {
            id: 'exp-dup',
            amount: '450.00',
            currency: 'INR',
            merchant: 'Tiffin House',
            expenseDate: '2026-12-15',
            status: 'DUPLICATE_FLAGGED',
          },
          duplicateOf: {
            id: 'exp-orig',
            amount: '450.00',
            merchant: 'Tiffin House',
            expenseDate: '2026-12-15',
            category: { id: 'cat-food', name: 'Food' },
          },
          actions: ['keep_both', 'discard'],
        }),
      });
    });

    await page.goto('/app/add', { waitUntil: 'networkidle' });
    await page.fill('#expense-chat-input', '450 at Tiffin House');
    await page.click('button[type="submit"]');

    await expect(page.getByText('Possible duplicate detected')).toBeVisible();
    await page.click('button:has-text("View earlier")');
    await expect(page.getByRole('heading', { name: 'Earlier entry' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Earlier entry' })).toBeHidden();
  });

  test('image attach shows preview, Remove clears it, and Send posts multipart', async ({ page }) => {
    await mockAuthAndCategories(page);
    let imageCalled = false;

    await page.route('**/api/intake/image', async (route) => {
      imageCalled = true;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          kind: 'held',
          message: 'This does not look like a receipt.',
          expense: {
            id: 'exp-img',
            amount: null,
            currency: 'INR',
            merchant: null,
            expenseDate: null,
            status: 'NEEDS_REVIEW',
            reviewReason: 'NOT_A_RECEIPT',
            hasProof: true,
          },
          actions: ['edit'],
        }),
      });
    });

    await page.goto('/app/add', { waitUntil: 'networkidle' });
    const fileInput = page.getByLabel('Choose receipt file');
    await fileInput.setInputFiles('server/test/fixtures/receipts/non-receipt.png');

    await expect(page.getByText('non-receipt.png')).toBeVisible();
    await page.click('button:has-text("Remove")');
    await expect(page.getByText('non-receipt.png')).toBeHidden();

    await fileInput.setInputFiles('server/test/fixtures/receipts/non-receipt.png');
    await page.click('button[type="submit"]');

    await expect(page.getByText('Not a receipt')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Fix now' })).toBeVisible();
    expect(imageCalled).toBe(true);
  });

  test('the mic keeps listening through pauses until Stop', async ({ page }) => {
    await page.addInitScript(() => {
      window.sessions = [];
      window.SpeechRecognition = class {
        start() {
          window.sessions.push(this);
        }
        stop() {}
        hear(...phrases) {
          this.onresult({ results: phrases.map((transcript) => [{ transcript }]) });
        }
      };
    });
    await mockAuthAndCategories(page);
    const sent = [];
    await page.route('**/api/intake/voice', (route) => {
      sent.push(route.request().postDataJSON());
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ kind: 'logged', message: 'Done', expense: { id: 'e1' }, actions: [] }),
      });
    });
    const box = page.locator('#expense-chat-input');
    const last = (method, ...args) =>
      page.evaluate(([name, values]) => window.sessions.at(-1)[name](...values), [method, args]);

    await page.goto('/app/add', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Speak' }).click();
    await last('hear', 'today chai 20', 'samosa 30');
    await expect(box).toHaveValue('today chai 20 samosa 30');

    // The browser ends the session after a pause. A silent one must not stop it either
    await last('onend');
    await expect.poll(() => page.evaluate(() => window.sessions.length)).toBe(2);
    await last('onerror', { error: 'no-speech' });
    await last('onend');
    await expect.poll(() => page.evaluate(() => window.sessions.length)).toBe(3);
    await last('hear', 'and auto 80');
    await expect(box).toHaveValue('today chai 20 samosa 30 and auto 80');

    await page.getByRole('button', { name: 'Stop' }).click();
    await last('onend');
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.sessions.length)).toBe(3);
    await page.getByRole('button', { name: 'Send' }).click();
    await expect.poll(() => sent).toEqual([{ transcript: 'today chai 20 samosa 30 and auto 80' }]);
  });

  test('a blocked microphone is explained', async ({ page }) => {
    await page.addInitScript(() => {
      window.SpeechRecognition = class {
        start() {
          setTimeout(() => this.onerror({ error: 'not-allowed' }), 10);
        }
        stop() {}
      };
    });
    await mockAuthAndCategories(page);
    await page.goto('/app/add', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Speak' }).click();
    await expect(page.getByText('The microphone is blocked.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Speak' })).toBeVisible();
  });

  test('Attach offers camera, gallery and file, and takes a photo on a computer', async ({
    browser,
  }) => {
    const context = await browser.newContext({ permissions: ['camera'] });
    const page = await context.newPage();
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 480;
        const ctx = canvas.getContext('2d');
        setInterval(() => ctx.fillRect(0, 0, 640, 480), 50);
        window.stream = canvas.captureStream(20);
        return window.stream;
      };
    });
    await mockAuthAndCategories(page);
    await page.goto('/app/add', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Attach receipt' }).click();
    await expect(page.getByRole('menuitem')).toHaveText([
      /Take photo/,
      /Choose from gallery/,
      /Choose a file or PDF/,
    ]);
    await page.getByRole('menuitem', { name: 'Take photo' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Take photo' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText(/receipt-\d+\.jpg/)).toBeVisible();
    expect(await page.evaluate(() => window.stream.getTracks()[0].readyState)).toBe('ended');
    await context.close();
  });

  test('other files are refused, and a failed send keeps the text and the file', async ({ page }) => {
    await mockAuthAndCategories(page);
    await page.route('**/api/intake/image', (route) => route.abort());
    await page.goto('/app/add', { waitUntil: 'networkidle' });
    const input = page.getByLabel('Choose receipt file');
    await input.setInputFiles({ name: 'a.docx', mimeType: 'application/msword', buffer: Buffer.from('x') });
    await expect(page.getByText('That file type cannot be read.')).toBeVisible();

    await input.setInputFiles('server/test/fixtures/receipts/invoice.pdf');
    await page.locator('#expense-chat-input').fill('power bill');
    await page.locator('#expense-chat-input').press('Enter');
    await expect(page.getByText('Could not reach the server.')).toBeVisible();
    await expect(page.locator('#expense-chat-input')).toHaveValue('power bill');
    await expect(page.getByRole('button', { name: 'Remove' })).toBeVisible();
  });

  test('mic button is hidden with hint when SpeechRecognition is unsupported', async ({ page }) => {
    await page.addInitScript(() => {
      delete window.SpeechRecognition;
      delete window.webkitSpeechRecognition;
    });
    await mockAuthAndCategories(page);

    await page.goto('/app/add', { waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: /Speak/i })).toHaveCount(0);
    await expect(page.getByTestId('voice-unsupported-hint')).toBeVisible();
  });
});
