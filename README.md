# ReceiptVault

**An expense tracker that keeps the proof.** Photograph a receipt, or type or say "aaj chai 20, samosa 30 aur auto 80". ReceiptVault reads it, records each expense, attaches the receipt and asks only when something is unclear.

React 19 · Node.js · Express 5 · PostgreSQL · Gemini · Cloudinary · Playwright

![Dashboard with this month's spending, a suggested expense and the quick add box](docs/images/dashboard-desktop.png)

## What it does

- **Three ways to add:** a photo or PDF, plain text (English or Hinglish), or a voice note. One message can hold several expenses.
- **Catches duplicates:** the same file, or the same shop and amount within a day, is held back and shown beside the earlier entry.
- **Asks instead of guessing:** a missing amount, an unclear date or a foreign currency goes to a review list with one question to answer.
- **One search box:** "dinner over 500" or "chai last month" finds the entry and its receipt.
- **Monthly limits and analytics** by category, day, month and time of day, plus suggestions learned from your own entries with plain SQL.

| Review a possible duplicate | Search in plain words |
|---|---|
| ![Two matching entries side by side](docs/images/review-desktop.png) | ![Results for dinner over 500](docs/images/search-desktop.png) |

| Analytics | Receipt on a phone |
|---|---|
| ![Spending charts](docs/images/analytics-desktop.png) | <img src="docs/images/receipt-phone.png" alt="A receipt opened on a phone" width="240"> |

All people, shops and receipts shown are made up.

## How it works

```mermaid
flowchart LR
  B[React app] -->|same-site /api| V[Vercel]
  V --> S[Express API on Render]
  S --> R{Validation and rules}
  R --> DB[(Neon Postgres)]
  S --> C[Cloudinary: private receipts]
  S <--> G[Gemini: text, photos, PDFs, voice]
  S <-. text only, if Gemini fails .-> Q[Groq]
```

## Engineering decisions

**The AI is treated as untrusted.** The model only extracts fields. Its JSON must pass a Zod schema, then plain server rules decide what happens. An amount that does not appear in the user's own words is never saved without asking. If every model fails, the entry goes to review and nothing is lost. The model cannot reach the database, choose a status or write a reply. See [AI_CONTRACT.md](docs/AI_CONTRACT.md).

**Duplicates are stopped under concurrency.** A per-user advisory lock, a partial unique index on the file's SHA-256 and a savepoint work together. A test uploads one file 50 times at once, three times over, and each round must give exactly 1 saved entry and 49 flagged ones. No lock is held while waiting for the AI or storage.

**Sessions survive real networks.** The access token lives in memory and the refresh token in an httpOnly cookie that changes on every use. A 30-second repeat window covers lost replies and second tabs, while later reuse ends every session. A database failure never signs anyone out.

**Receipts are private.** Files are checked by their magic bytes, never written to the server's disk, stored with authenticated access, and served only after an ownership check.

**Money is never added up in floating point.** Amounts are `NUMERIC` in SQL, and totals are worked out there or in whole paise. Expense dates are plain dates in the user's timezone.

More in [ARCHITECTURE.md](docs/ARCHITECTURE.md), and every bug found with its cause in [BUGLOG.md](docs/BUGLOG.md).

## Testing

| Command | What it checks |
|---|---|
| `npm test` | API, rules, user isolation, search and concurrency against a real PostgreSQL database |
| `npm run test:responsive` | Every page from 320px to 1440px, motion, failure states, and full journeys against the real server in Chrome and on iPhone (WebKit) |
| `npm run lint` | ESLint |

Tests use fakes for AI and file storage, so they cost nothing and give the same result every time.

## Run it locally

You need Node 22 to 24, two PostgreSQL databases (one for tests; [Neon](https://neon.tech) is free), a Gemini API key and a Cloudinary account.

```bash
npm install
cp .env.example .env    # then fill in the values
npm run migrate
npm run dev             # http://localhost:5173
```

`npm run sample` makes a sample account with four months of made-up expenses and receipts, and prints how to sign in. Run `npx playwright install` once before the browser tests. To host it, follow [DEPLOY.md](docs/DEPLOY.md).

## Project layout

```
client/   React app: pages, components, lib
server/   Express API: routes, services, rules (pure functions), llm, storage
tests/    Browser tests
docs/     Specification, API, database schema, decisions and bug log
```

## Known limits

- No password reset or email verification yet.
- Text printed inside an image can mislead the AI about that one expense. It cannot do anything else.
- Rate limits are kept in memory, so running several servers would need a shared store.
- On free hosting the server sleeps when idle, and the first visit waits for it to wake.
- AI accuracy has not been measured yet. The method is set out in [EVAL_PLAN.md](docs/EVAL_PLAN.md).
