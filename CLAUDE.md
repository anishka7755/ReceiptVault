# ReceiptVault

@AGENTS.md

## Every session
- Before doing anything, read docs/PROGRESS.md (state, decisions, pending checks) and docs/PHASES.md (chunk order and exit tests).
- Finish by updating both, plus docs/BUGLOG.md for any bug found, then make one commit per chunk.
- Never read, print or commit .env. Variable names are in .env.example and docs/PROGRESS.md.

## Owner override (2026-12-18)
Replaces the one-chunk limit in AGENTS.md and the /next skill: consecutive non-CORE chunks may be batched when the owner approves the batch. Still pause for CORE chunks (C13, C14), for accounts or secrets, and when docs disagree or tests cannot be fixed cleanly.

## Workflows
/next, /status and /explain are defined in .agents/skills/<name>/SKILL.md. The files in .claude/skills/ only point there, so edit the originals.
