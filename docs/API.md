# API

Base /api. JSON unless noted. Auth: `Authorization: Bearer <access>` on all routes except health and auth register/login/refresh. Money is a string ("450.00"). Dates are YYYY-MM-DD. Other users' ids return 404.

Error: `{"error":{"code":"VALIDATION","message":"plain words","fields":{}}}`
Codes: VALIDATION 400, UNAUTHENTICATED 401, NOT_FOUND 404, CONFLICT 409, FILE_TOO_LARGE 413, BAD_FILE_TYPE 415, RATE_LIMITED 429, UPLOAD_FAILED 502, AI_UNAVAILABLE 503, INTERNAL 500.
Limits: 300 requests/min and 30 intake/min per user; sign-in routes 100 per 15 min per address, and 10 failed sign-ins per 15 min per email. JSON body 100 KB. 50 categories per user. Passwords 8 characters to 72 bytes.

## Health and auth
- GET /health -> {ok, db}
- POST /auth/register {email,password(min 8),displayName} -> 201 {user, accessToken} + cookie; seeds default categories
- POST /auth/login {email,password} -> {user, accessToken} + cookie; same error for unknown email and wrong password
- POST /auth/refresh (cookie) -> {user, accessToken}, rotates cookie; the old one may repeat for 30 s, later reuse ends all sessions
- POST /auth/logout -> 204, revokes token
- GET /auth/me -> {user}

## Categories and budgets
- GET /categories ; POST {name,color} ; PATCH /categories/:id ; DELETE /categories/:id
- GET /budgets?month=YYYY-MM ; PUT /budgets {categoryId,month,limit} (upsert) ; DELETE /budgets/:id

## Intake (all return Reply)
- POST /intake/text {note}
- POST /intake/transcribe multipart: audio (16 kHz mono WAV, max 5 MB) -> {transcript}, "" when there is no speech; creates nothing; 503 AI_UNAVAILABLE when no model answers
- POST /intake/voice {transcript}
- POST /intake/image multipart: image (photo or PDF), note?
Reply:
```json
{"kind":"logged|question|duplicate|held",
 "message":"server template",
 "expense":{},
 "question":{"field":"amount|date|confirm_amount",
   "chips":[{"label":"Yesterday","value":"2026-11-26"}]},
 "duplicateOf":{},
 "actions":["undo","keep_both","discard","edit","later"]}
```
question only for kind question; duplicateOf only for duplicate.
Several expenses: {"kind":"multi","message","replies":[Reply],"sharedQuestion":null|{field:"date",message,chips,expenseIds}}. Answer a shared question with POST /expenses/:id/answer for each id.
Any intake reply may have "notice": the expense was recorded but its file could not be stored.

## Expenses
- Expense: {id, amount, currency, merchant, category, categorySource, note, expenseDate, expenseTime, loggedAt, source, hasProof, status, reviewReason, reviewReasons, duplicateOf, updatedAt}
- GET /expenses?q&from&to&categoryId(uuid|none)&status=all|LOGGED|NEEDS_REVIEW|DUPLICATE_FLAGGED&proof=yes|no&min&max&sort=date|amount|logged&order=asc|desc&page=1&pageSize=20 (max 100) -> {items,total,page,pageSize,amountTotal,pendingTotal,interpreted:[{kind,label,text}],closeMatches}; status defaults to all; q rules in SEARCH.md; newest first lists entries with no date first; closeMatches is a list of Expense (max 5), filled only when total is 0
- GET /expenses/:id/proof -> image or PDF bytes (owner only, Cache-Control private)
- POST /expenses/:id/proof multipart image -> {expense}; only if hasProof false; no model call; 409 with duplicateOf if the hash already exists
- GET /expenses/review -> {items,count}; each item is an Expense plus earlier (the Expense it repeats, or null) and suggestedAmount ({value, from:"usual"|"read"} or null)
- GET /expenses/:id -> {expense, events, duplicateOf}
- PATCH /expenses/:id {amount?,merchant?,categoryId?,expenseDate?,expenseTime?,note?} -> {expense}; re-runs rules; categorySource becomes user
- POST /expenses/:id/answer {field,value} -> Reply
- POST /expenses/:id/resolve {action:"log"|"keep_both"|"keep_new"|"discard", fields?} -> {expense|null}. log: NEEDS_REVIEW with valid fields; may return duplicate (409 CONFLICT with duplicateOf; the values are kept and the entry becomes DUPLICATE_FLAGGED). NOT_A_RECEIPT needs fields.confirmReceipt true. keep_both: only DUPLICATE_FLAGGED, needs amount and date, sets dup_override. keep_new: only DUPLICATE_FLAGGED with an amount and date; deletes the earlier entry and takes its receipt and category if this one has none; 409 if the earlier one is gone. discard: delete
- DELETE /expenses/:id -> 204 (used by Undo). Removes image only if unshared

## Suggestions and habits
- GET /suggestions -> {enabled, items:[{key,merchant,amount,category,reason}]} max 3
- POST /suggestions/:key/accept -> Reply (server recomputes; 409 if no longer valid)
- POST /suggestions/:key/dismiss {mode:"today"|"never"} -> 204
- GET /habits -> {items:[{key,merchant,category,usualAmount,neverSuggest}]}
- DELETE /habits/:key -> 204 (forget)
- PATCH /habits/:key {neverSuggest:false} -> 204
:key is the URL-encoded merchant_key.

## Settings
- GET /settings ; PATCH /settings {timezone?,displayName?,suggestionsEnabled?,habitsEnabled?} -> {settings:{timezone,currency,displayName,suggestionsEnabled,habitsEnabled}}
- DELETE /me {password, confirm:"DELETE"} -> 204; deletes images, then the account and all its rows; on image failure return 502 and keep rows; a wrong password is 400 VALIDATION

## Analytics (what counts: 01_SPEC_CHANGES.md A6)
Every total comes with pending, the part of it that is still in Review. It is already included, never added on top.
- GET /analytics/summary?period=this_month|past_week|past_month|all&month -> {spent,budgetTotal,budgetRemaining,proofPercent,entryCount,reviewCount,pending:{amount,count,withoutAmount},categories:[{id,name,spent,pending,limit}]} (includes Uncategorized; budgetRemaining = chosen or current month limits minus spend in budgeted categories; period changes spent, entryCount, proofPercent and pending only; past_week = last 7 days, past_month = last 30)
- GET /analytics/trends?month -> {daily:[{date,total,pending}],monthly:[{month,total,pending}] (last 6, zeros filled)}
- GET /analytics/patterns?from&to -> {dayOfWeek:[7 x {day,total,pending}], timeOfDay:{morning,afternoon,evening,night,unknown}, timeOfDayPending:{same keys}}

## Export
Not linked from the app since 2026-12-18 (owner request); kept for data requests (LAUNCH.md).
- GET /export.csv (same filters as GET /expenses, no paging) -> text/csv: date,time,merchant,category,amount,currency,status,note,has_receipt. Cells starting = + - @ tab or CR are prefixed with '
