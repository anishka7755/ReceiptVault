# Bug log

| Date | Chunk | Symptom | Cause | Fix |
|---|---|---|---|---|
| 2026-12-01 | C02 | Budget month `2026-11` returned as `2026-10` | `pg` parsed Postgres `date` into local midnight `Date` (IST), and `.toISOString()` shifted it back to UTC (`2026-10-31`) | Formatted `to_char(month, 'YYYY-MM')` directly in SQL instead of converting through JS `Date`/UTC |
| 2026-12-18 | C07 | Dashboard Quick add always failed against the real API | The request body was an object, not JSON text; the mocked test never checked it | Send `JSON.stringify({ note })`; the test now checks the body |
| 2026-12-18 | C06 | The category list was empty when changing an expense on Add expense | The page read `items`, but the API returns `categories`; the mock had the same mistake | Read `categories`; mocks match the API |
| 2026-12-18 | C08 | Two quick filter changes lost the first one | The router's previous params lag one render behind the URL | Build each change from `window.location.search` |
| 2026-12-18 | C08 | The page scrolled sideways at 1024px with long rows | The flex `main` could not shrink below the table width | `min-w-0` on `main`, smaller cell padding below xl |
| 2026-12-18 | C07 | The note typed in Quick add did not appear in the chat | Its message had a type the page does not draw | Use the same type as typed messages |
| 2026-12-18 | C04 | Fixing an entry that matched an earlier one failed with no way to keep both | resolve "log" rolled back and left the entry unflagged | Save the values and flag it as a duplicate |
| 2026-12-18 | C04 | Completing a held entry by PATCH skipped the duplicate check | editExpense never called it | Check when an edit completes a held entry |
| 2026-12-18 | C04 | Keep both left an entry in Review after the missing amount was filled in | It kept the old reasons | Only an unconfirmed "not a receipt" stays |
| 2026-12-18 | C06 | "Not a receipt" entries could never be logged, and "Decide later" showed twice | The form never sent the confirmation; the chip and a button both showed | Send confirmReceipt on save; hide the chip |
| 2026-12-18 | C05 | Receipt upload failed with the real services | CLOUDINARY_API_SECRET in .env holds the API key (401), and one storage failure stopped the whole upload | Owner sets the real secret; the expense is now recorded anyway, with a notice |
| 2026-12-18 | C03 | Receipts could not be read and text took 40 seconds | The chosen Gemini model was overloaded (503) or timed out; files had no backup model; the status was misread as a network error | Backup models, a shorter first try, status read from the SDK message |
| 2026-12-18 | C03 | Only one expense was recorded per message | Prompt v1 and its schema allowed one | Prompt v2 returns a list |
| 2026-12-18 | C06 | Voice stopped after a pause | Speech recognition ran once, without continuous mode or restart | Restart until Stop, keep the words, explain errors |
| 2026-12-18 | C06 | The "synthetic receipts" in the tests were blank 64px images | Placeholder files | scripts/make-receipts.mjs renders real ones, including a PDF |
| 2026-12-18 | C06 | Voice still failed after the first fix | It relied on the browser speech service, which differs per browser and drops out | Record the audio and transcribe it with Gemini; refuse silence |
| 2026-12-18 | C06 | Replies showed dates as 2026-12-18 and ₹1250 | Raw values in the templates | 18 Dec 2026 and ₹1,250 |
| 2026-12-18 | C01 | Icons appeared late on phones | The icon font was 3.4 MB | Subset of the icons in use, 38 KB |
