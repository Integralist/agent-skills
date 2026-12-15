# Go Tooling Reference

Detail for the tooling steps in [conventions-go](../SKILL.md): installing
tools, choosing `go fix` fixers, and looking up APIs with `go doc`.

## Installing missing tools

Check the latest stable release for each version below instead of copying the
example tags verbatim (or match the versions already pinned in the repo's
`Makefile` or installer script).

If the repo pins tools in `.mise.toml` (or `mise.toml`), install them with
`mise install` and run commands through `mise exec --` in non-activated
shells. If a repo has no `.golangci.yml`, `golangci-lint` falls back to
`~/.golangci.yml` (or a global wrapper on `PATH`) without modifying the repo.

Without a tool manager, install `golangci-lint` (v2) at a pinned
version—delegate to a repo's sha256-verified installer script (such as
`bin/lint-tools.sh`) when one exists, or pin both the release installer tag
and version—never via `go install`, `go get -tool`, or an unpinned `HEAD`
script:

```bash
GOLANGCI_LINT_VERSION=v2.15.0
curl -sSfL "https://raw.githubusercontent.com/golangci/golangci-lint/${GOLANGCI_LINT_VERSION}/install.sh" \
  | sh -s -- -b "$(go env GOPATH)/bin" "${GOLANGCI_LINT_VERSION}"
```

When adding linting to a repo without `.golangci.yml`, fetch the baseline into
the repo root and verify it:

```bash
curl -fsSL https://raw.githubusercontent.com/Integralist/dotfiles/main/.golangci.yml \
  -o .golangci.yml
golangci-lint config verify
```

Pin standalone Go tools at explicit versions in `go.mod` with `go get -tool`
(or install globally with `go install` in zero-dependency modules):

```bash
go get -tool fillmore-labs.com/errortype@v0.0.13     # requires Go 1.26+
go get -tool github.com/kojah/gohawk@v0.8.1          # requires Go 1.26+
go get -tool golang.org/x/vuln/cmd/govulncheck@v1.9.0
```

If an installed binary is not found on `PATH`, add `$(go env GOBIN)` (or
`$(go env GOPATH)/bin`). See the pinned
[Gohawk installation guide](https://github.com/kojah/gohawk/blob/d5b1c83eae03553d40cbd9d12d238d3e7d346ed8/docs/installation.md#install-the-cli).

## Modernizing with `go fix`

`go fix` runs every registered fixer by default, so preview before applying:

```bash
go fix -diff ./path/to/pkg/...                 # review; exits 1 when changes exist
go fix ./path/to/pkg/...                       # apply after review
go fix -diff -rangeint ./path/to/pkg/...       # only rangeint
go fix -stringsseq=false ./path/to/pkg/...     # all except stringsseq
```

It respects `go.mod`'s `go` directive; raise the directive only when the task
deliberately adopts a newer feature. Read fixer docs with `go tool fix help`
or `go tool fix help <name>`. Mark deprecated wrappers/shims with
`//go:fix inline` when `go fix` should rewrite callers.

## Looking up APIs

Use gopls `go_package_api` for workspace packages, and `go doc` (`-src`,
`-cmd`, `-u`, `-all`) from inside the module for dependencies so it resolves
the version pinned by `go.mod`. Check the Go spec, `go doc`, or release notes
and cite the source rather than guessing.
