# Evaluation plan (C13 and C14). Synthetic data only.

## Datasets (eval/data/, each item with ground-truth JSON, fixed random seed)
| Set | Size | Contents |
|---|---|---|
| Receipt images | 60-100 | HTML templates rendered to PNG: restaurant, grocery, fuel, cab, UPI success; ₹, Rs, INR; rotated, blurred, cropped |
| Text notes | 80-100 | clear, Hinglish, ambiguous, invalid, injection, future dates |
| Voice transcripts | 30-40 | typed imitations of recognition errors; real audio only if self-recorded, reported separately |
| Duplicate cases | 20 | identical bytes, re-saved JPEG, crop, same amount+merchant twice |
Invented merchants only. Label each item expected_status and expected fields; fix a reference date and timezone so relative dates are stable.

## Splits
Each of the first three sets: 60% dev, 40% held-out, stratified by category of case. Tune v1 to v3 on dev only. Report held-out once per version without reading its errors to tune. Few-shot examples appear in neither set.

Since prompt v2 one item can hold several expenses, so ground truth is a list and the sets include messages with 2 to 5 expenses.

## Run
npm run eval -- --set=dev|heldout --prompt=v1 [--limit=n]
- Runs the real extraction and rules code (no HTTP, throwaway test data for duplicate cases).
- Cache each response by hash of item, prompt version and model in eval/cache/; resume after stopping.
- Wait EVAL_DELAY_MS between calls. On 429, record it, stop cleanly, resume later.
- Count the planned calls first and print them. Three versions need roughly 510-720 calls; check your daily quota in AI Studio.
- Do not mix models inside one results table. Disable the fallback during eval and record the model ID.

## Metrics
| Metric | Definition |
|---|---|
| Amount exact | correct amounts / items whose truth has an amount |
| Date match | resolved date equal / items with a truth date |
| Merchant match | normalized key equal / items with a truth merchant |
| Category agreement | equal category / items with a truth category |
| Review precision | truly should-review among routed to review or flagged by rules (exclude duplicate cases) |
| Review recall | routed to review among truly should-review |
| False-accept rate | ambiguous or invalid items auto-LOGGED with an invented or wrong value / all ambiguous or invalid items |
| Exact duplicate recall | identical-byte cases flagged / all (expected 100%) |
| Near and re-saved recall | measured separately, reported as is |
| Latency | p50 and p95 of successful extraction calls |
| 429 share | 429 responses / calls attempted |
Always print counts (n/N) beside percentages. Infrastructure failures are reported separately and excluded from accuracy, never silently.

## Output
eval/results/<set>-<prompt>-<date>.json and a markdown table. Commit results. Optional regex-only baseline for text notes.

## Honesty rules
Report only what the script prints. Small synthetic sets: say so. Never edit ground truth to raise a score; log truth fixes in BUGLOG.md. Resume numbers come only from these files and test output.
