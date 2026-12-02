# Go Tooling Reference

Detail for the tooling steps in [conventions-go](../SKILL.md): installing
tools, choosing `go fix` fixers, and looking up APIs with `go doc`.

## Installing missing tools

Install `golangci-lint` (v2) through its official release installer—never via
`go install` or `go get -tool`:

```bash
curl -sSfL https://raw.githubusercontent.com/golangci/golangci-lint/HEAD/install.sh \
  | sh -s -- -b "$(go env GOPATH)/bin"
```

Fetch the baseline `.golangci.yml` into the repo root if missing and verify it:

```bash
curl -fsSL https://raw.githubusercontent.com/Integralist/dotfiles/main/.golangci.yml \
  -o .golangci.yml
golangci-lint config verify
```

Pin standalone Go tools in `go.mod` with `go get -tool` (or install globally
with `go install` in zero-dependency modules):

```bash
go get -tool github.com/kojah/gohawk@latest          # requires Go 1.26+
go get -tool golang.org/x/vuln/cmd/govulncheck@latest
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
