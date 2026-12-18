# Screens and behaviour

Layout and wording come from design/screens. This file says how they work. Routes: / home; /signup, /signin; /app (Dashboard), /app/add, /app/review, /app/expenses, /app/analytics, /app/settings. /app/* needs sign-in.

## public_home (C11)
Signed out: Sign in, Try it (to /signup). Signed in: Sign out, Go to dashboard. Feature buttons switch the preview. Mobile menu is a left side drawer with backdrop; closes on a link, close button, backdrop and Escape; keep focus inside while open. Footer shows only what the design shows after the approved changes. If smart suggestions were cut, mention none.

## sign_in_sign_up (C02)
One card, two states (/signup, /signin). Password at least 8 characters. Inline errors, progress on button, back to home.

## dashboard (C07)
Period chips (This month, Past week, Past month, All time) drive spent, entries and receipt percent; remaining is always the current month. Review banner and count (hidden at zero). Entries in Review are part of every total, with a yellow dot (components/ReviewDot.jsx) beside each number they affect; the Spent card says "Includes ₹1,250 to review. 2 more have no amount yet" and links to Review. Quick add: Enter or Record sends text intake and opens Add with the reply. Suggested card (C10) with Add today, Not now, Stop suggesting; show up to 3 stacked. Category budgets, Recent entries (3 latest), See trends, View all. The sidebar footer shows the account and Sign out; on phones Sign out is in Settings.

## add_expense (C04 API, C06 UI)
Chat with replies logged (Undo, Change), question (one, chips, Decide later), duplicate (Keep both, Discard, View earlier), held (reason, Fix now). Attach with preview and Remove; Speak records, shows the live loudness, and puts the words in the box to check (hide with a hint if unsupported); Send. Drag and drop on desktop, camera or gallery on phones. Conversation resets on reload.

## review (C09)
One card per flagged entry. Actions: missing amount: Confirm usual amount if available, else enter amount; missing date: Choose date (today pre-filled); duplicate: both entries side by side with every choice (components/DuplicateChoice.jsx, also in the chat); others: Edit. Discard asks to confirm. All clear shows only when the list is empty.

## all_expenses (C08, C09)
Search and filters per SEARCH.md. Table from the lg breakpoint, cards below. Defaults: all dates, all categories, all entries, newest first, 20 per page. Badge shows Logged, Needs review or Duplicate. View proof opens the modal: zoom 75-150%, history, close with Escape. Rows without proof show None and, in details, Attach receipt. Dates are a dropdown beside the title, and phones have Sort by next to it. Category and Status are always visible; there is no Filters button and no CSV button (owner request 2026-12-18).

## analytics (C07, was Budgets and trends)
Order: daily spending and six-month totals, day of week and time of day, then the monthly budget bars last (owner request 2026-12-18). Month select; chips sit inside the budget card and filter only its bars (All, Over budget, each category). Daily chart is cumulative. Six-month, day-of-week (highest day in over-budget colour, as drawn) and time-of-day with Unknown. Charts may be built with chart.js or plain markup, whichever matches the design HTML exactly; include text summaries.

## settings (C09, C10)
Timezone selectable; currency read only (INR). Category chips with manage action. Suggestions and Remember my habits switches. Learned list with Forget. Delete my data.

## Words for review reasons
Possible duplicate, Same receipt, Missing amount, Unclear amount, Missing date, Check date, Not rupees, Invalid amount, Not a receipt, Could not read.
