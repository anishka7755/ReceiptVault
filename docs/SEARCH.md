# Search: find any receipt fast (C08)

One box finds anything, among thousands of entries, with no query language to learn.

## Behaviour
- Search runs while typing (250ms pause), cancels older requests, and keeps text and filters in the URL so Back and refresh work.
- Empty box and no filters: all entries, newest first. A search covers all dates and statuses unless the user picks one.
- "/" focuses the box on desktop. A clear (x) button resets.
- The server returns what it understood as chips (for example "Food", "Over ₹500", "Last month", "With receipt"). Removing a chip removes that word.
- Show "{n} entries · ₹{total} logged". Highlight matched text. 20 per page.
- No results: say so, offer "Search all dates", "Clear filters", and close matches.
- Recent searches (5) shown on focus, kept per user in the browser, cleared at sign out.
- View proof is one tap from any result.

## Query understanding (pure function rules/searchQuery.js, no AI)
| Typed | Means |
|---|---|
| tiffin | text in shop, note or typed input, or category name |
| food | category Food, or text "food" |
| 450, ₹450, 1,250 | that exact amount, or the digits in text |
| over 500, >500, above 500 | amount greater than |
| under 200, <200, below 200 | amount less than |
| 100-300, between 100 and 300 | amount range, inclusive |
| today, yesterday, this week, last week, this month, last month | dates in the user's timezone; week starts Monday |
| november, nov 2026, 26 nov, 26/11 | month or day, day before month; no year means the latest past one |
| with receipt, no receipt | proof filter |
| review, duplicate | status |
All parts combine with AND; remaining words must each match. Quoted text is matched literally. Anything not understood is plain text. Filter controls override the same kind of word.

## Server
- search_text is a generated column (shop, note, typed input) with a trigram index (schema.sql).
- Parameterized ILIKE with %, _ and \ escaped. Every query starts with user_id.
- Fuzzy fallback: only when there are no results and text words exist, use pg_trgm word_similarity (threshold 0.4) and label them "Close matches".
- Page results in SQL; never load all rows into the browser.

## Tests (C08)
Every table row above; combinations; special characters; other user's rows never appear; spelling slip returns a close match. Seed 5,000 synthetic expenses and record the measured p95 of 50 mixed searches against the test database in PROGRESS.md. Goal: under 500ms; if missed, report it, do not hide it.

## Limit
Text printed inside a receipt image is not searchable; only extracted shop, amount, date, category and your note are. Adding item words would change AI_CONTRACT.md and needs approval.
