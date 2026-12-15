# Go Makefile Template

Starter `Makefile` for repositories containing Go code, using `golangci-lint`
(v2) and `go fix`. Copy or merge into the repo's `Makefile`, fetch the baseline
`.golangci.yml` into the repo root if missing, look up the latest stable
release for each pinned `*_VERSION` variable (or match existing repo pins),
adjust `GO_TOOLS` or `.DEFAULT_GOAL` as needed, and add `.env.mk` to
`.gitignore`.

<!-- markdownlint-disable MD010 MD013 -->
```makefile
# Go Code Quality Makefile
#
# Core tooling:
#
#   1. golangci-lint (v2) — single binary bundling linters and formatters.
#      Reads .golangci.yml in this repo, walking up to ~/.golangci.yml as fallback.
#
#      - Linters (linters: in .golangci.yml):
#        govet (with nilness), errcheck, staticcheck, revive, gocritic, gosec,
#        sloglint, modernize, ineffassign, unused, errorlint, exhaustive, etc.
#
#      - Formatters (formatters: in .golangci.yml):
#        gci (import order: std -> 3rd-party -> github.com/fastly -> local),
#        goimports, and gofumpt (with extra rules).
#
#   2. go fix — built into the Go toolchain; runs modernizer analyzers with
#      in-place fixes or unified diff checks (-diff).
#
# Standalone Go tools (not bundled in golangci-lint, managed via GO_TOOLS):
#
#   - errortype   (error pointer/value consistency, comparisons, and naming)
#   - gohawk      (concurrency and resource-lifecycle analysis)
#   - govulncheck (vulnerability scanning)

# Load per-developer overrides (gitignored)
-include .env.mk

SHELL := /usr/bin/env bash
.DEFAULT_GOAL := help

# ─── Overridable Variables (A-Z) ─────────────────────────────────────────────

DIFF ?= false                                          ## Set DIFF=true to preview go-errortype/go-fix/go-fmt without modifying files
ERRORTYPE_FLAGS ?=                                     ## Extra flags passed to errortype (e.g. -recommended locally)
ERRORTYPE_VERSION ?= v0.0.13                           ## Pinned fillmore-labs.com/errortype version
FIX ?= false                                           ## Set FIX=true to apply auto-fixes in go-errortype/go-lint
GO_PACKAGES ?= ./...                                   ## Go package pattern to check, test, or fix
GO_TEST_FLAGS ?= -race                                 ## Flags passed to go test
GO_TOOL_PREFIX ?= go tool                              ## Tool runner prefix (clear with GO_TOOL_PREFIX= to use PATH binaries)
GOHAWK_VERSION ?= v0.8.1                               ## Pinned github.com/kojah/gohawk version
GOLANGCI_LINT_BIN_DIR ?= $(shell go env GOPATH)/bin    ## Install directory for golangci-lint
GOLANGCI_LINT_CONFIG_DEST ?= .golangci.yml             ## Destination when fetching baseline .golangci.yml
GOLANGCI_LINT_CONFIG_REF ?= main                       ## Git ref (branch or commit SHA) for baseline .golangci.yml
GOLANGCI_LINT_CONFIG_URL ?= https://raw.githubusercontent.com/Integralist/dotfiles/$(strip $(GOLANGCI_LINT_CONFIG_REF))/.golangci.yml ## URL for baseline .golangci.yml
GOLANGCI_LINT_FLAGS ?=                                 ## Extra flags passed to golangci-lint run
GOLANGCI_LINT_VERSION ?= v2.15.0                       ## Pinned golangci-lint release version
GOVULNCHECK_VERSION ?= v1.9.0                          ## Pinned golang.org/x/vuln/cmd/govulncheck version

# Standalone Go tools tracked via `go get -tool` (or `go install` when GO_TOOL_PREFIX is empty).
# Pin explicit versions here; never add golangci-lint (install its release binary via tools-install).
GO_TOOLS ?= \
	fillmore-labs.com/errortype@$(strip $(ERRORTYPE_VERSION)) \
	github.com/kojah/gohawk@$(strip $(GOHAWK_VERSION)) \
	golang.org/x/vuln/cmd/govulncheck@$(strip $(GOVULNCHECK_VERSION))

# ─── Utilities ───────────────────────────────────────────────────────────────

check_defined = \
	$(strip $(foreach 1,$1, \
		$(call __check_defined,$1,$(strip $(value 2)))))
__check_defined = \
	$(if $(value $1),, \
		$(error Undefined $1$(if $2, ($2))$(if $(value @), \
				required by target `$@')))

# ─── Help ────────────────────────────────────────────────────────────────────

.PHONY: help
help: ## Display available targets and variables
	@echo "Targets:"
	@MAX_LEN_TARGET=$$(grep -h -E '^[0-9a-zA-Z_.-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "; max=0} {len=length($$1); if (len>max) max=len} END {print max}'); \
	grep -h -E '^[0-9a-zA-Z_.-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | \
	awk -v max_len="$$MAX_LEN_TARGET" 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-" max_len "s\033[0m %s\n", $$1, $$2}'
	@echo ""
	@echo "Variables:"
	@MAX_LEN_VAR=$$(grep -h -E '^[0-9a-zA-Z_.-]+\s[?:]?=.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = "[?:]?=.*?## "; max=0} {len=length($$1); if (len>max) max=len} END {print max}'); \
	grep -h -E '^[0-9a-zA-Z_.-]+\s[?:]?=.*?## .*$$' $(MAKEFILE_LIST) | sort | \
	awk -v max_len="$$MAX_LEN_VAR" 'BEGIN {FS = "[?:]?=.*?## "}; {printf "  \033[36m%-" max_len "s\033[0m %s\n", $$1, $$2}'
	@echo ""
	@echo "Default target:"
	@printf "  \033[36m%s\033[0m\n" $(.DEFAULT_GOAL)

# ─── CI (A-Z) ────────────────────────────────────────────────────────────────

.PHONY: ci-check
ci-check: ci-lint test ## Run all CI checks locally (lint, vuln scan, and tests)

.PHONY: ci-lint
ci-lint: go-errortype go-hawk go-lint go-vuln ## Run CI static analysis, error/concurrency checks, and vuln scan

# ─── Go Quality & Tests (A-Z) ────────────────────────────────────────────────

.PHONY: go-deps-update
go-deps-update: ## Update Go dependencies and tidy go.mod
	go get -u -t ./...
	go mod tidy
	@if [ -d "vendor" ]; then go mod vendor; fi

.PHONY: go-errortype
go-errortype: ## Check Go error type consistency and comparisons with errortype (opts: DIFF=true, ERRORTYPE_FLAGS, FIX=true, GO_PACKAGES)
	$(strip $(GO_TOOL_PREFIX)) errortype $(if $(filter true,$(DIFF)),-fix -diff,$(if $(filter true,$(FIX)),-fix)) $(strip $(ERRORTYPE_FLAGS)) $(GO_PACKAGES)

.PHONY: go-fix
go-fix: ## Run go fix modernizers (opts: DIFF=true, GO_PACKAGES)
	go fix $(if $(filter true,$(DIFF)),-diff) $(GO_PACKAGES)

.PHONY: go-fmt
go-fmt: tools-config ## Format Go files with golangci-lint fmt: gci, goimports, gofumpt (opts: DIFF=true, GO_PACKAGES)
	golangci-lint fmt $(if $(filter true,$(DIFF)),--diff) $(GO_PACKAGES)

.PHONY: go-hawk
go-hawk: ## Analyze Go concurrency and resource lifecycle with gohawk (opts: GO_PACKAGES)
	$(strip $(GO_TOOL_PREFIX)) gohawk $(GO_PACKAGES)

.PHONY: go-lint
go-lint: tools-config ## Lint Go code and check formatting with golangci-lint (opts: FIX=true, GOLANGCI_LINT_FLAGS, GO_PACKAGES)
	golangci-lint run $(if $(filter true,$(FIX)),--fix) $(strip $(GOLANGCI_LINT_FLAGS)) $(GO_PACKAGES)

.PHONY: go-test
go-test: ## Run Go unit tests (opts: GO_TEST_FLAGS, GO_PACKAGES)
	go test $(strip $(GO_TEST_FLAGS)) $(strip $(GO_PACKAGES))

.PHONY: go-test-bench
go-test-bench: ## Run Go benchmark tests (opts: GO_PACKAGES)
	go test -bench=. -benchmem -run=^$$ $(strip $(GO_PACKAGES))

.PHONY: go-vuln
go-vuln: ## Scan Go dependencies and code for vulnerabilities (govulncheck)
	$(strip $(GO_TOOL_PREFIX)) govulncheck $(GO_PACKAGES)

# ─── Tool Management (A-Z) ───────────────────────────────────────────────────

# Checks repo -> parent dirs -> $HOME via `golangci-lint config path`; only
# downloads when no config is found anywhere.
.PHONY: tools-config
tools-config: ## Ensure a .golangci.yml exists, fetching baseline if missing
	@if ! golangci-lint config path >/dev/null 2>&1; then \
		echo "No .golangci.yml found; fetching baseline to $(strip $(GOLANGCI_LINT_CONFIG_DEST))..."; \
		curl -fsSL "$(strip $(GOLANGCI_LINT_CONFIG_URL))" -o "$(strip $(GOLANGCI_LINT_CONFIG_DEST))"; \
	fi

# When GO_TOOL_PREFIX is set (default: `go tool`), tools are pinned in go.mod
# via `go get -tool` and invoked as `go tool <name>` so every developer and CI
# job runs the same version. Clearing GO_TOOL_PREFIX= falls back to `go install`
# onto PATH so zero-dependency modules can keep go.mod untouched. Prefer a
# repo-owned, sha256-verified installer (such as bin/lint-tools.sh) for
# golangci-lint when one exists; bump versions by editing the pinned variables
# and re-running `make tools-install`.
.PHONY: tools-install
tools-install: ## Install pinned golangci-lint, baseline config, and GO_TOOLS
	curl -sSfL "https://raw.githubusercontent.com/golangci/golangci-lint/$(strip $(GOLANGCI_LINT_VERSION))/install.sh" | sh -s -- -b "$(strip $(GOLANGCI_LINT_BIN_DIR))" "$(strip $(GOLANGCI_LINT_VERSION))"
	@$(MAKE) tools-config
ifneq ($(strip $(GO_TOOL_PREFIX)),)
	@set -e; $(foreach tool,$(GO_TOOLS),go get -tool "$(tool)";)
else
	@set -e; $(foreach tool,$(GO_TOOLS),go install "$(tool)";)
endif

.PHONY: tools-verify
tools-verify: tools-config ## Print active golangci-lint config path and verify it against the v2 schema
	@echo "Config: $$(golangci-lint config path)"
	golangci-lint config verify

# ─── Standard Targets (A-Z, satisfies checkmake) ─────────────────────────────

.PHONY: all clean test
all: ci-check ## Run full CI check (lint, vuln scan, and tests)

clean: ## Clear Go test cache
	go clean -testcache

# Aggregates all language test suites (add other suites as prerequisites, e.g. python-test).
test: go-test ## Run all test suites
```
<!-- markdownlint-enable MD010 MD013 -->
