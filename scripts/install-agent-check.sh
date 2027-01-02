#!/usr/bin/env bash
# Install scripts/agent-check.mjs to ~/.agents/bin/ with an executable wrapper
# (keeping the .mjs extension so Node always loads it as ESM) and symlink it
# onto ~/.local/bin/agent-check.

set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
step="$root/scripts/step.sh"

mkdir -p "$HOME/.agents/bin" "$HOME/.local/bin"

install_runner() {
	cp "$root/scripts/agent-check.mjs" "$HOME/.agents/bin/agent-check.mjs"
	cat <<'EOF' > "$HOME/.agents/bin/agent-check"
#!/usr/bin/env bash
exec node "$HOME/.agents/bin/agent-check.mjs" "$@"
EOF
	chmod +x "$HOME/.agents/bin/agent-check"
	ln -sfn "$HOME/.agents/bin/agent-check" "$HOME/.local/bin/agent-check"
}

export -f install_runner
export root
bash "$step" "agent-check → ~/.agents/bin/agent-check" bash -c install_runner
