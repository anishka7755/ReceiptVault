# Intake rules (pure functions in server/src/rules, one test per row)

## Input limits
Note or transcript 1 to 1000 characters (optional with a file). File JPG, PNG, WebP, HEIC or PDF by magic bytes, max 10 MB; the client downscales photos to about 1600 px and converts other photo types to JPG. SHA-256 of the received bytes.

## Merchant key
Lowercase, Unicode NFKD, drop accents and punctuation, remove trailing "pvt", "ltd", "private", "limited", collapse spaces. Empty or missing: null.

## Date resolution
Use chrono.en.GB on date_text with logged_at in the user's timezone as reference (day before month). today/aaj = today; yesterday/last night = yesterday. "kal" = ambiguous, treat as missing. For text and voice, date_text must appear in the note (case-insensitive), else missing. No date_text: MISSING_DATE. Review form pre-fills today. time_hint: clock time as given; morning 09:00, afternoon 14:00, evening 19:00, night or "last night" 22:00; otherwise null. For vague words store the original words in extraction.

## Amount grounding (text and voice only)
Grounded if the amount equals a number in the note: digits with optional commas, decimals or k suffix (1.5k = 1500). Number words are not auto-trusted. Not grounded: UNGROUNDED_AMOUNT, ask "Did you pay ₹X?". With an image, grounding is skipped; this is a known limit against image prompt injection.

## Rules, in priority order (collect all that apply)
| Reason | Condition |
|---|---|
| AI_UNAVAILABLE | no provider answered |
| INVALID_OUTPUT | schema failed |
| NOT_A_RECEIPT | image and is_receipt_like false |
| CURRENCY_MISMATCH | currency differs from user's, or note has $, usd, dollar, eur, gbp |
| INVALID_AMOUNT | amount <= 0 or > MAX_AMOUNT |
| MISSING_AMOUNT | amount null |
| UNGROUNDED_AMOUNT | see above |
| SUSPICIOUS_DATE | more than 1 day ahead or over 5 years old |
| MISSING_DATE | missing, ambiguous or unparseable |
Never clamp. For CURRENCY_MISMATCH, INVALID_AMOUNT and UNGROUNDED_AMOUNT store amount NULL; raw value stays in extraction.
Category: match a user category by name, case-insensitive; else null. Never create one. Missing category does not block logging.

## Several expenses in one message or file
Every rule runs on each expense. All entries of one message are saved in one transaction, or none. Payments on one file share its proof: the first holds the unique hash and the others set dup_override. The same file sent again gives one DUPLICATE_FLAGGED entry.

## Duplicates and insert (one transaction)
1. pg_advisory_xact_lock(hashtextextended(user_id, 0)).
2. Exact: any OTHER row of this user with the same image_sha256: DUPLICATE_FLAGGED, EXACT_PROOF, duplicate_of = earliest such row. Wins over other reasons (keep them in review_reasons). Reuse its proof URL.
3. If no reasons: Near: a non-flagged OTHER row with same merchant_key (not null), same amount, expense_date within 1 day: DUPLICATE_FLAGGED, NEAR_DUPLICATE. Accepted suggestions check the same date only.
4. Otherwise reasons: NEEDS_REVIEW; none: LOGGED.
5. SAVEPOINT before insert. On unique violation of exp_user_hash_uq: ROLLBACK TO SAVEPOINT, find the original, insert as DUPLICATE_FLAGGED.
6. Write an expense_events row.
Also check the hash before uploading, to skip needless uploads.

## Replies (fixed server text; fill {values})
| Case | kind | message |
|---|---|---|
| LOGGED | logged | Done ✓ ₹{amount} at {merchant} · {category} · {date} |
| amount missing | question | How much did you pay{ for merchant}? |
| ungrounded | question | Did you pay ₹{amount}? |
| date missing | question | When did you pay? chips Today, Yesterday |
| duplicate | duplicate | This looks like ₹{amount} at {merchant} on {date}. Is it a second payment? |
| currency | held | That is not rupees. I saved it in Review. |
| invalid | held | An amount must be above zero and within the limit. Saved in Review. |
| bad date | held | That date looks wrong. Saved in Review. |
| not receipt | held | This does not look like a receipt. Saved in Review. |
| AI failed | held | I could not read this right now. It is saved in Review. |
Missing merchant or category: omit that part. Same file with no amount: "This receipt was already added." One question at a time: amount first, then date. A chip "Decide later" is always offered. An unreadable answer: say so once and keep it in Review.

## Attaching a receipt later
Same file checks and hash. If the user already has that hash, return 409 with the earlier entry. Otherwise upload, set has_proof, catch the unique violation (409, delete the new upload), add an event. Values are not changed.

## Answers and resolve
Checks never compare a row with itself. An answer or edit on a DUPLICATE_FLAGGED row keeps it flagged until keep_both or discard. Editing an already LOGGED row validates fields but does not run the near-duplicate check.
answer re-runs all rules and duplicate checks under the lock. A user-typed or tapped value counts as grounded. User edits clear only the reasons they fix; AI reasons clear once amount and date are valid. log requires amount and date and no unresolved INVALID or SUSPICIOUS condition; a user confirming an old date on the review form may log it if not in the future.
