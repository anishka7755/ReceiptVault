# Bug log

| Date | Chunk | Symptom | Cause | Fix |
|---|---|---|---|---|
| 2026-12-01 | C02 | Budget month `2026-11` returned as `2026-10` | `pg` parsed Postgres `date` into local midnight `Date` (IST), and `.toISOString()` shifted it back to UTC (`2026-10-31`) | Formatted `to_char(month, 'YYYY-MM')` directly in SQL instead of converting through JS `Date`/UTC |
