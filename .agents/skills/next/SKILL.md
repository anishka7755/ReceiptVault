---
name: next
description: Run ONLY when the user types /next. Continues the ReceiptVault build by exactly one chunk - read progress, plan, build, test, update progress, commit, stop. Never start this on your own.
---
Only run these steps if the user typed /next, or is approving a plan that /next left waiting.

1. Read AGENTS.md, docs/PROGRESS.md and docs/PHASES.md in full. Also read docs/01_SPEC_CHANGES.md and the docs listed for the chunk. For UI work read docs/DESIGN.md, MOTION.md (and the motion CSS), DESIGN_SCREENS.md, RESPONSIVE.md, every part of the matching docs/design/screens file, and, once C01 is done, run npm run design:preview and open the rendered screen. Search work also reads SEARCH.md.
2. Pick the first unchecked chunk in the PHASES.md table order. An IN_PROGRESS chunk is resumed first. If none is checked, that is C01. Do exactly one chunk. Do not start the next one. If it is too big for one session, finish and commit a tested part, leave it IN_PROGRESS with the remaining steps in PROGRESS.md, and stop; then skip marking it done.
3. Write a short plan under "Current chunk" in docs/PROGRESS.md: chunk ID, files to touch, tests to add, plan status. If the chunk is CORE: set "Plan status: AWAITING_APPROVAL", show the plan, and STOP before writing code. If PROGRESS.md already shows AWAITING_APPROVAL for this chunk, do not rewrite it: if the user clearly approved in this chat, set "Plan status: APPROVED" and continue; otherwise show the plan and ask. If it shows APPROVED or IN_PROGRESS, resume from there. Non-CORE chunks use IN_PROGRESS.
4. Implement it following docs/schema.sql, docs/API.md, docs/AI_CONTRACT.md and docs/INTAKE_RULES.md. If the code must deviate from a doc, stop and ask first; if approved, update that doc in the same chunk.
5. Run the tests and linter. For UI also run npm run test:responsive and the matching checks in DESIGN.md and MOTION.md. Fix failures. Never mark a chunk done while tests fail. If blocked after two honest attempts, write the blocker under Blockers in PROGRESS.md and stop. If the exit test needs a manual check, list the exact steps and wait for the user to confirm before marking done.
6. Use synthetic data only. Never write secrets anywhere except the git-ignored .env, which the user edits. Never print key values.
7. Update docs/PROGRESS.md: mark the chunk done in PHASES.md, completed list, decisions and why, files changed, test results (real output only), known bugs, env var names added (names only), how to run, next chunk. Append any bug to docs/BUGLOG.md as symptom, cause, fix. If PROGRESS.md is near 8,000 characters, move all but the last 3 chunk entries to docs/history/.
8. Write docs/interview/<chunk ID>.md with 3 interview questions this chunk lets the user answer, each with a two-line answer anchor, and add one line to docs/INTERVIEW_NOTES.md.
9. Make a git commit with a clear message. Check git status first so .env is not included.
10. Stop. Print: what was built, how the user can see it, which parts to hand-write or re-read, and the next chunk. Tell the user to start a new chat and type /next.
