# Bug log

| Date | Chunk | Symptom | Cause | Fix |
|---|---|---|---|---|
| 2026-12-01 | C02 | Budget month `2026-11` returned as `2026-10` | `pg` parsed Postgres `date` into local midnight `Date` (IST), and `.toISOString()` shifted it back to UTC (`2026-10-31`) | Formatted `to_char(month, 'YYYY-MM')` directly in SQL instead of converting through JS `Date`/UTC |
| 2026-12-18 | C07 | Dashboard Quick add always failed against the real API | The request body was an object, not JSON text; the mocked test never checked it | Send `JSON.stringify({ note })`; the test now checks the body |
| 2026-12-18 | C06 | The category list was empty when changing an expense on Add expense | The page read `items`, but the API returns `categories`; the mock had the same mistake | Read `categories`; mocks match the API |
| 2026-12-18 | C08 | Two quick filter changes lost the first one | The router's previous params lag one render behind the URL | Build each change from `window.location.search` |
| 2026-12-18 | C08 | The page scrolled sideways at 1024px with long rows | The flex `main` could not shrink below the table width | `min-w-0` on `main`, smaller cell padding below xl |
