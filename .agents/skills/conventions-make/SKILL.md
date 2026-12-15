---
name: conventions-make
description: >-
  MANDATORY for any work on Makefiles (Makefile, *.mk). Load this before
  editing, reviewing, or creating any Makefile or *.mk file. House Makefile
  conventions covering structure, help targets, noun-first target grouping,
  variables, tool management, CI targets, and checkmake linting.
metadata:
  model-tier: moderate
---

> [!NOTE]
> If invoked directly with no specific task, load these conventions and stop.
> They are ready to apply when asked to write, edit, or review Makefiles.

House deltas for `Makefile` and `*.mk` files so every repo shares a predictable,
self-documenting CLI. In an established repo, match its existing conventions
where they differ.

## Go repositories

Whenever a repo contains Go code (including multi-language repos) and you are
creating or overhauling its `Makefile`:

1. Read and include the Go variables (`DIFF`, `FIX`, `GO_*`, `GOLANGCI_LINT_*`)
   and targets (`ci-check`, `ci-lint`, `go-*`, `tools-*`) from
   [GO-TEMPLATE.md](references/GO-TEMPLATE.md).
2. Look up the latest stable release of each pinned tool (`errortype`,
   `golangci-lint`, `gohawk`, `govulncheck`)—for example via `gh release view` or
   `go list -m -versions`—and update the template's `*_VERSION` variables
   before writing the `Makefile` (unless matching versions already pinned by
   the repo, such as in `.mise.toml` or `bin/lint-tools.sh`).
3. Ensure a repo-local `.golangci.yml` exists in the project root. If none is
   present, fetch the baseline from
   `https://raw.githubusercontent.com/Integralist/dotfiles/main/.golangci.yml`
   (adjusting repo-specific settings such as `gci` local module prefixes if
   needed) and run `golangci-lint config verify` when `golangci-lint` is
   installed. No separate `revive.toml` is needed; all `revive` rules live in
   `.golangci.yml`.

## Layout and comments

- Set `SHELL := /usr/bin/env bash` and `.DEFAULT_GOAL := help` near the top
  (override `.DEFAULT_GOAL` in service repos where `run` or `test` is better).
- Load per-developer overrides with `-include .env.mk` and ensure `.env.mk` is
  in `.gitignore`.
- Separate logical groups with 80-column section banners
  (`# ─── Section Name ───…`).
- Start the file with a short header comment naming the core tools, linters,
  and formatters the file drives. Leave blank `#` lines between numbered items
  and nested bullet lists so the block stays easy to scan.

## Naming and ordering

- **Noun-first target prefixes:** Prefix related targets with a shared noun
  (`go-*`, `ci-*`, `tools-*`, `deploy-*`) so `make help` groups them
  alphabetically.
- **Sort A-Z:** Sort overridable variables alphabetically (unless an evaluation
  dependency requires another order) and sort targets alphabetically inside
  each section.
- **Mode flags over duplicate targets:** Use boolean variables (`DIFF=true`,
  `FIX=true`) with `$(if $(filter true,$(VAR)),...)` instead of adding separate
  `*-diff` or `*-fix` aliases.
- **Multi-language `test` aggregator:** Keep `test` as the top-level target
  that runs every test suite in the repo (for example, `test: go-test`, adding
  `python-test` as another prerequisite when a second language is added). Keep
  language-scoped targets (`go-test`) focused on that language alone.
- **CI targets:** Provide `ci-lint` (static analysis and vulnerability checks)
  and `ci-check` (`ci-lint` plus `test`) so CI workflows can fan out jobs
  while contributors have one local parity target.

## Help and variables

- Include a `help` target that parses `##` doc comments on both targets and
  overridable variables (`?=` / `:=`), prints them sorted alphabetically, and
  displays `.DEFAULT_GOAL`. Document optional overrides in target descriptions
  as `(opts: VAR1, VAR2=val)`.
- Use the `check_defined` macro (see
  [GO-TEMPLATE.md](references/GO-TEMPLATE.md)) to fail fast with a clear usage
  hint whenever a target requires a variable.
- Keep test flags (`GO_TEST_FLAGS ?= -race`) separate from target packages
  (`GO_PACKAGES ?= ./...`) so callers can override either independently.
- Wrap quoted variables that carry inline `##` doc comments in
  `$(strip $(VAR))` because GNU Make preserves trailing spaces before `#`.

## Tool management

- Pin every tool in `GO_TOOLS` (such as `errortype`, `gohawk`, and
  `govulncheck`) to an explicit version variable
  (`<pkg>@$(strip $(<TOOL>_VERSION))`) instead of floating `@latest`, and
  invoke them through `GO_TOOL_PREFIX ?= go tool`.
  - When `GO_TOOL_PREFIX` is non-empty, `tools-install` runs
    `go get -tool <pkg>@<version>` so versions are pinned in `go.mod` and run
    via `go tool <name>`.
  - When `GO_TOOL_PREFIX` is cleared (`GO_TOOL_PREFIX=`), `tools-install` falls
    back to `go install <pkg>@<version>` so zero-dependency modules can keep
    `go.mod` clean and invoke binaries from `PATH`.
- When a repo pins tools with `mise` (`.mise.toml` / `mise.lock`), run
  `mise install` in `tools-install` and wrap tool invocations in `mise exec --`
  so targets work in non-activated shells. In multi-module repos, pass `-c`
  with the root `.golangci.yml` path so nested modules share one config.
- Otherwise, install binary-distributed tools like `golangci-lint` at a pinned
  version in `tools-install`—delegate to a repo's sha256-verified installer
  script (such as `bin/lint-tools.sh`) when one exists, or pin both the
  official release installer URL and version argument—never via `go get -tool`,
  `go install`, or an unpinned `HEAD` script. Omit `tools-update`; bump
  versions explicitly by updating the pinned variables in a PR and re-running
  `make tools-install`.
- Gate lint/format targets on a `tools-config` prerequisite that checks
  `golangci-lint config path` and fetches the baseline `.golangci.yml` to
  `GOLANGCI_LINT_CONFIG_DEST` (`.golangci.yml` by default) only when no config
  is found. Pin `GOLANGCI_LINT_CONFIG_REF` to a commit SHA if CI ever fetches
  it instead of committing `.golangci.yml`.

## Linting

- Check Makefiles with `checkmake --config ~/.config/checkmake.ini Makefile`
  when `checkmake` is installed.
- Declare `.PHONY` on every non-file target, include the standard `all`,
  `clean`, and `test` phony targets, and keep recipe bodies at or under 15
  lines (move longer logic into a script under `scripts/` or `bin/`).
