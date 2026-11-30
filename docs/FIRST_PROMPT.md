# Antigravity first prompt (paste into a new agent chat)

```
You are starting work on the project in this workspace. Do these steps in order and report each one. If anything cannot be loaded or found, say so plainly and STOP. Do not improvise rules, commands or documents.

1. Confirm whether AGENTS.md was loaded as workspace rules. Quote its BOOT RULE and HANDOFF RULE.
2. List the three skills you can see for this workspace (/next, /status, /explain) and the file path of each. Antigravity workflows are not used here.
3. List every file under docs/ that you can read, including docs/design/. Confirm that each screen in docs/design/screens has all its parts, and read the dashboard parts; describe that screen in two lines. The design is HTML only. Read docs/MOTION.md and list three animations with their durations. Then state in your own words the three override rules in AGENTS.md (design, responsive, search).
4. Run /status (follow .agents/skills/status/SKILL.md). Change nothing.
5. If steps 1 to 4 all succeeded, run /next for chunk C01 only (follow .agents/skills/next/SKILL.md). C01 is not CORE, so no plan approval is needed, but still ask me before running terminal commands.
6. Stop after C01. Do not start C02. Tell me to open a new chat and type /next.

The design in docs/design is final: do not redesign anything. Never put portfolio or demo-project wording in the product. Use synthetic data only. Never ask me to paste keys or passwords into chat.
```
