#!/usr/bin/env bash
# Install the upstream tuicr skill matching the locally installed tuicr version.

set -euo pipefail

step=(bash scripts/step.sh)

if [ "${1:-}" = "--install" ]; then
	ver=$2
	dest="$HOME/.agents/skills/tuicr"
	url="https://github.com/agavra/tuicr/archive/refs/tags/v${ver}.tar.gz"
	tmp=$(mktemp -d)
	trap 'rm -rf "$tmp"' EXIT

	curl -fsSL "$url" | tar -xz -C "$tmp" --strip-components=2 "tuicr-${ver}/skills/tuicr"
	mkdir -p "$dest"
	rsync -a --delete "$tmp/tuicr/" "$dest/"
	chmod +x "$dest"/*.sh
	exit 0
fi

if ! command -v tuicr >/dev/null 2>&1; then
	"${step[@]}" --skip "tuicr skill: tuicr not found — install with brew install tuicr"
	exit 0
fi

ver=$(tuicr --version | awk '{print $2}')
"${step[@]}" "tuicr skill (v$ver) → ~/.agents/skills/tuicr/" bash "$0" --install "$ver"
