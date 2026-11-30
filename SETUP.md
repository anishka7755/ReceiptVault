# Setup (each step under 5 minutes)

Needed: Antigravity, Git, Node 24 LTS, a modern browser.

1. Check tools: run `node -v` (v24.x) and `git --version`. Install any that are missing (install time may vary).
2. Unzip receiptvault-kit.zip. You get one folder, receiptvault/. Put it where you keep projects, outside other repos.
3. Show hidden files and confirm these exist: AGENTS.md, .env.example, .gitignore, .agents/skills/next/SKILL.md, status/SKILL.md, explain/SKILL.md, docs/PHASES.md.
4. Open ReceiptVault_animated_preview.html (sent with the kit, not inside it) in a browser and confirm this is your approved design, animations included.
5. In the receiptvault folder run: `git init`, `git add .`, `git commit -m "Add project kit"`. If asked, set your git name and email first.
6. In Antigravity open the receiptvault folder itself as the workspace (not its parent). Keep terminal command approval ON. Never enable auto-run for all commands.
7. Create a free Neon account and project. Make two databases or branches: development and test.
8. Create a free Cloudinary account. Note where cloud name, API key and secret are shown.
9. In Google AI Studio create a Gemini API key and note a current Flash-Lite model ID. Check your daily limit there. Optional: a Groq key and model for the text fallback.
10. Copy .env.example to .env. Fill values locally. Generate JWT_SECRET with the command in the file. Never paste keys into any chat. Run `git status`: .env must NOT be listed.
11. Open a new agent chat, paste the block from docs/FIRST_PROMPT.md, and send.
12. Approve commands one at a time after reading them. Refuse anything that deletes files outside the project or prints .env.

Vercel and Render accounts are not needed until C12. C01 also downloads a Playwright browser; approve it.

Do not invite real users until docs/LAUNCH.md is complete.

Keys can wait: C01 needs the two database URLs, C02 JWT_SECRET, C05 Cloudinary, C06 Gemini.

## What success looks like
- Rules confirmed, with the two rules quoted.
- Three skills listed, docs listed.
- /status: 0 of 15 chunks, next C01, nothing missing.
- C01: client/, server/, root package.json, database schema applied.
- `npm test`, `npm run test:responsive` and `npm run lint` pass; `npm run dev` starts both.
- docs/PROGRESS.md updated, C01 ticked in PHASES.md, docs/interview/C01.md written.
- One new commit, then: "Open a new chat and type /next."

Check it yourself: `git log --oneline`, `npm test`, `npm run dev`.

## Troubleshooting
| Problem | Do this |
|---|---|
| Rules not loaded | Workspace root must be receiptvault/. Agent panel "..." > Customizations > Rules. File is exactly AGENTS.md at the root. Reopen workspace, new chat |
| /next not found | Check .agents/skills/next/SKILL.md (folder and exact name). Customizations > Skills. New chat or reopen. Meanwhile send: "Read .agents/skills/next/SKILL.md and follow it" |
| Agent skips steps | Say: "Stop. You skipped step N of .agents/skills/next/SKILL.md. Read PROGRESS.md and complete it." If code came before a CORE approval, ask it to show the changed files and revert them |
| Agent starts a second chunk | Stop it; ask to revert uncommitted changes from that chunk (check git status first) |
| Chunk too big for one chat | Ask it to commit the tested part and save remaining steps in PROGRESS.md; /next in a new chat resumes it |
| Tests fail twice or stuck over an hour | New chat in the Claude Project with docs/PROGRESS.md and the error |
| .env was committed | Stop. Rotate every key, then ask Claude how to clean history. Do not push |

## Daily loop
1. New Antigravity chat. 2. /status. 3. /next. 4. CORE chunk: read the plan before approving; hand-write or re-read the core logic. 5. Run the app and tests yourself, then /explain after CORE chunks. 6. Stuck over an hour: new Claude chat with docs/PROGRESS.md and the error.
