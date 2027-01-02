# Quality checks

Run formatters and linters through `~/.agents/bin/agent-check` (on `PATH` as
`agent-check`) rather than guessing targets per repo.

## Modes

- **During implementation (`agent-check --fix`):** Formats changed files, runs
  safe autofixes, then runs linters. Run before tests so mechanical failures
  surface first.
- **Read-only verification (`agent-check --check`):** Never edits files. Uses
  check/diff flags and scopes fallback linters to changed files or lines
  (`--new-from-rev=<base>`). Use in `code-review` and before committing.
- **Bootstrap missing tools (`agent-check --install-tools`):** Installs pinned
  global convention tools on request. Never auto-download during a commit or
  review.

## Resolution order

1. **Project targets (blocking):** Inspects `Makefile`, `Justfile`,
   `Taskfile.yml`, `package.json`, `.mise.toml`, and `pyproject.toml`, running
   matching format and lint targets through `mise exec --` or `uv run` when
   configured.
2. **Convention fallbacks (blocking on changed lines):** For changed file types
   not covered by Layer 1 (or repos without a Makefile), runs installed tools
   from `conventions-*` skills using repo config first, then global config
   (`~/.golangci.yml`, `~/.config/checkmake.ini`):
   - **Go (`*.go`):** `golangci-lint fmt`/`run`, `errortype`, `gohawk`,
     `govulncheck`
   - **Python (`*.py`):** `ruff format`/`check`, `mypy` or `pyright`
   - **Make (`Makefile`, `*.mk`):** `checkmake`
   - **Markdown (`*.md`):** `markdownlint` and `mdformat --number` (excluding
     `**/skills/**`, `**/prompts/**`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`)
3. **Missing tools and bypass:** Missing binaries are reported as unavailable
   gaps with `agent-check --install-tools` without blocking the commit. Passing
   `--check --staged` runs are cached by `git write-tree` so repeated pre-commit
   checks on an unchanged index return immediately. Set `AGENT_CHECK_SKIP=1`
   only for an intentional exception.
