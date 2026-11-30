---
name: explain
description: Run ONLY when the user types /explain. Explains the last finished chunk at interview level and saves practice questions.
---
1. Read docs/PROGRESS.md to find the last finished chunk and the files it changed.
2. Explain the core logic of those files in plain language, in this order: Problem, Constraint, Decision, Trade-off, Result. For Result use only recorded test or eval output; if none exists, say so.
3. List 5 likely interview questions about it, each with a two-line answer anchor. Be honest: state real user status as it actually is (none before launch), synthetic eval data, AI tools helped build it.
4. Append them to docs/interview/<chunk ID>.md (create it if missing).
5. Do not change any code.
