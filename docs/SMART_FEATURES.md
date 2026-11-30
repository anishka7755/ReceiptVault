# Smart features (chunk C10; learned categories and usual amounts)

All of it is SQL over the user's own LOGGED rows plus habit_prefs. No model calls, no training. Rows older than forgotten_at are ignored for that merchant_key.

## Switches (Settings)
- habits_enabled false: no remembered categories, no usual amounts, no suggestions.
- suggestions_enabled false: no suggestion cards; other habit help still works.
- Forget: set forgotten_at for that merchant. Existing expenses are unchanged.
- Stop suggesting: never_suggest true (reversible in Settings). Not now: snoozed_until = today.

## Remembered category
If the model gives no valid category, use the latest category the user chose (category_source 'user') for that merchant_key, and mark category_source 'habit'. Show "from your past choice" with a one-tap change.

## Usual amount chip
When asking for an amount and merchant_key has the same amount in at least 3 of its last 5 logged rows, offer chip "Usual: ₹X". Tapping it is the user's own answer. Never fill it silently.

## Suggestions (max 3, only if nothing logged today for that merchant)
- Frequent: same merchant_key and amount on 3 or more different days in the previous 7. Reason: "Logged {n} times in the last 7 days".
- Monthly: in each of the previous 3 calendar months, same merchant_key, amounts within 10%, day of month within 3 days of each other; today within 3 days of the median day; nothing this month. Reason: "Paid around the {day} for 3 months". Suggest the latest amount.
Accept: server recomputes, then runs the normal rules with source 'suggestion', date today, near-duplicate check for the same date only. Reply includes Undo.

## Rules
Never add an entry without a tap. Always show why. Never nag: no pop-ups, emails or push notifications. No suggestion about other people or debts.

## Tests
Frequent and monthly cases, below threshold, already logged today, paused, forgotten, never, snoozed, other user's data excluded, double tap on accept never gives two logged rows (the second gets 409, or is flagged if both race).

## Honest limit
These are simple thresholds, not prediction. Describe them that way in the README and interviews.
