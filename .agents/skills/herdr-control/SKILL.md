---
name: herdr-control
description: >-
  Open, arrange, or inspect spaces, tabs, and panes in the Herdr desktop app.
  Use when the user asks to open a new space, tab, or split in Herdr, start an
  agent session in a visible pane, or check what Herdr is showing.
allowed-tools: Bash(herdr-app ls), Bash(herdr-app status), Bash(herdr-app commands), Bash(herdr-app --skill), Bash(herdr-app do space.new:*), Bash(herdr-app do tab.new:*), Bash(herdr-app do pane.split:*)
metadata:
  model-tier: trivial
---

Change what the user sees in their Herdr window, using the `herdr-app` CLI.

**Check Herdr is running.** Run `herdr-app status` first. If no window answers,
tell the user Herdr isn't running and stop.

**Read the manual.** Run `herdr-app --skill`. It is the current,
version-matched guide to every command and argument, so this skill does not
copy it. If `herdr-app` is not found, try `~/.local/bin/herdr-app`.

**Choose the tool by what the user wants to see.**
- Visible in the window (a new space, tab, or split): use
  `herdr-app do <command>`, such as `space.new`, `tab.new`, or `pane.split`.
- Background work the user need not watch: use `hc` (read `hc --skill`).
  A terminal started with `hc run` does not appear in the window unless it
  carries the `herdr.space` label.

**Act safely.**
1. Run `herdr-app ls` first and use the IDs it prints. Never guess a pane ID.
2. Give every new space or tab an explicit `--name`.
3. New spaces and tabs take focus. Pass `--focus false` when the user is
   still working in the current one.
4. Closing a pane, tab, or space ends the terminals in it. Ask before closing.
5. Never stop, signal, or restart the Herdr app or core.

Done when the command printed the new IDs and `herdr-app ls` shows them. Report
the space or tab name to the user.
