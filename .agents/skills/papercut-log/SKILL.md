---
name: papercut-log
description: >-
  Log recurring tool, CLI, doc, or skill friction ("papercuts") to a local
  append-only log without interrupting the current task. Use when an agent
  hits a broken CLI flag, silent error, stale skill instruction, or repeated
  workaround/retry, or when the user asks to log or list papercuts.
argument-hint: "[--skill=<name>] [--list] [steering]"
metadata:
  model-tier: trivial
---

Capture concrete workflow friction in `~/.agents/papercuts.jsonl` so later
[durable-rules](../durable-rules/SKILL.md) sessions can fix root causes and
turn failures into eval cases without derailing the current task.

## Guardrails

- **Log only real friction:** Record broken flags, silent errors, stale skill
  or doc instructions, wrong defaults, or repeated tool retries. Skip one-off
  typos, expected test failures in user code, and normal debugging.
- **No secrets or bulk content:** Never record tokens, keys, credentials, full
  prompts, or file contents—store short factual summaries only.
- **Never touch repo files:** Only append to `~/.agents/papercuts.jsonl` (or
  the path in `PAPERCUT_LOG`). Always print a one-line notice when logging so
  the user sees it happened.
- **Stay brief:** Recording a papercut should take one command and never derail
  or pause the user's primary task.

## Usage

Resolve `<skill-dir>` from this skill's directory (for example,
`~/.agents/skills/papercut-log`) and run
[`scripts/log-papercut.mjs`](scripts/log-papercut.mjs):

1. **Log a papercut:**

   ```bash
   node "<skill-dir>/scripts/log-papercut.mjs" add \
     --skill="<skill-name-or-tool>" \
     --kind="<tool-bug|skill-gap|stale-doc|silent-error>" \
     --tried="<exact command or step>" \
     --expected="<what docs or skill claimed>" \
     --actual="<what actually happened>" \
     --fix="<short proposed fix>"
   ```

   Pass `--skill=<name>` when known (otherwise name the tool or `general`).
   Report one line (`Logged papercut: <skill> — <actual>`) and resume the task.
2. **List logged papercuts (`--list`):**

   ```bash
   node "<skill-dir>/scripts/log-papercut.mjs" list [--skill=<name>]
   ```

   Prints entries grouped by skill/tool with counts so recurring friction
   stands out.
3. **Prune resolved entries (only after explicit user approval):**

   ```bash
   node "<skill-dir>/scripts/log-papercut.mjs" prune --skill="<name>"
   ```

   Removes entries matching `--skill` (or `--all` when confirmed) after
   [durable-rules](../durable-rules/SKILL.md) lands the fix.
