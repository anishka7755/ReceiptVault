# Architecture

```mermaid
flowchart LR
  B[Browser: React app] -->|HTTPS| V[Vercel: static client + /api rewrite]
  V -->|/api/*| S[Render: Express API]
  S --> DB[(Neon Postgres)]
  S --> C[Cloudinary: proof images]
  S --> L[llmClient]
  L --> G[Gemini: text and images]
  L -. text fallback .-> Q[Groq]
  B -. voice .-> W[Browser speech service]
```

Local dev: Vite proxies /api to localhost:4000, so cookies behave as in production.

## Server modules
- routes/: auth, categories, budgets, intake, expenses, suggestions, analytics, settings, health
- middleware/: auth, rateLimit, upload, errors
- rules/: amount, date, currency, grounding, status (pure functions, no I/O)
- services/: intake, duplicates, habits, analytics, exportCsv, deleteData
- llm/: llmClient, providers (gemini, groq), schema, prompts/v1.js
- storage/: storageClient (Cloudinary, authenticated delivery) with a fake for tests
- rules/searchQuery.js and services/search (SEARCH.md)

## Intake flow (one path for text, voice, upload)
```mermaid
sequenceDiagram
  participant U as User
  participant A as API
  participant C as Cloudinary
  participant M as Model
  participant D as Postgres
  U->>A: note and/or image
  A->>A: auth, rate limit, input checks, SHA-256
  A->>D: same user, same hash?
  A->>C: upload (skipped if hash exists)
  A->>M: extract (timeout, one retry, fallback)
  A->>A: Zod check, date, grounding, rules
  A->>D: BEGIN, advisory lock, duplicate checks, insert, event, COMMIT
  A-->>U: reply (logged, question, duplicate, held)
```
The model call happens outside the database transaction. Never hold a lock while waiting for a network service.

## Question and answer flow
The entry is saved as NEEDS_REVIEW first. POST /api/expenses/:id/answer validates the answer, re-runs the rules under the same lock and returns the next reply. Nothing depends on chat memory.

## Failure handling
| Failure | Behaviour |
|---|---|
| Model error, timeout, 429, bad JSON | Save NEEDS_REVIEW with proof |
| Cloudinary fails | Return UPLOAD_FAILED; client keeps the file and note for retry. If a note exists, offer "Save note only" |
| Database fails after upload | Delete the new upload (best effort), return error |
| Server asleep | Client shows "Waking the server", polls /api/health, retries GETs. Do not blindly resend an intake; check recent entries first |

## Deployment (C12)
client/vercel.json rewrites /api/(.*) to the Render URL, and all other paths to index.html. Set trust proxy so rate limits see the client address; verify this on the live site. Environment values are set in the Render and Vercel dashboards by the user.
