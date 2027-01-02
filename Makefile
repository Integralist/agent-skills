.PHONY: install install-agents sync-skills install-claude install-claude-section install-pi install-pi-section install-gemini install-copilot install-opencode install-codex install-swival install-google-workspace-mcp install-tools rules check-google-workspace-mcp update-google-workspace-mcp check-install check-skills check-specs

# Every action runs through scripts/step.sh, which prints one status line and
# swallows the command's output unless it fails — see that file for the modes.
# Recipe lines are silenced with @ so the status lines are the only output.
STEP := bash scripts/step.sh
OPINJECT := bash scripts/op-inject.sh
PKG_TIMEOUT ?= 30
PI_VERSION_CHECK_TIMEOUT ?= 10000
PI_INSTALL_JOBS ?= 4
PI_MODELS ?= false

ifeq ($(SKIP_AUDIT),1)
export npm_config_audit := false
endif

install-agents:
	@$(STEP) --section "Agents"
	@mkdir -p ~/.agents
	@$(STEP) "AGENTS.md → ~/.agents/AGENTS.md" cp .agents/AGENTS.md ~/.agents/AGENTS.md
	@bash scripts/install-agent-check.sh
	@$(STEP) "skills/ → ~/.agents/skills/ (preserving synced/ and tuicr/)" rsync -a --delete --exclude='/synced/' --exclude='/tuicr/' .agents/skills/ ~/.agents/skills/
	@bash scripts/install-tuicr-skill.sh

sync-skills:
	@mkdir -p ~/.agents
	@$(STEP) "skills/ → ~/.agents/skills/ (preserving synced/ and local extras)" rsync -a --exclude='/synced/' .agents/skills/ ~/.agents/skills/

# Shared CLI tools driven by skills in more than one harness. Installed via
# Homebrew; skipped with guidance when brew is absent.
install-tools:
	@$(STEP) --section "Tools"
	@if command -v brew >/dev/null; then \
		if brew list tuicr >/dev/null 2>&1; then \
			$(STEP) --ok "tuicr already installed"; \
		else \
			$(STEP) "tuicr (brew install)" brew install tuicr || exit 1; \
		fi; \
	else \
		$(STEP) --skip "tuicr: Homebrew not found — install manually from https://tuicr.dev/"; \
	fi

PI_PACKAGES := \
	git:github.com/Integralist/pi-auto-model \
	git:github.com/Integralist/pi-auto-suggest \
	git:github.com/Integralist/pi-btw \
	git:github.com/Integralist/pi-clean-view \
	git:github.com/Integralist/pi-context-shake \
	git:github.com/Integralist/pi-event-hooks \
	git:github.com/Integralist/pi-prompt-history \
	git:github.com/Integralist/pi-skill-argument-hints \
	git:github.com/Integralist/pi-stash \
	git:github.com/Integralist/pi-statusbar \
	git:github.com/Integralist/pi-subagents \
	git:github.com/Integralist/pi-transcript-enhancer

# Install Pi, its configured packages, and global settings. The leaf section
# target lets the top-level installer run this after shared setup only once.
# Copy settings before package updates so each `pi update <source>` can resolve
# its declaration. Updates change package files, not the package list.
# models.json stays in the repo as a reference
# and is copied only with PI_MODELS=true. mcp.json is templated because it
# contains the Context7 API key; scripts/op-inject.sh bakes it in, skipping
# gracefully without Fastly 1Password access.
install-pi: install-tools
	@$(MAKE) --no-print-directory install-pi-section

install-pi-section:
	@$(STEP) --section "Pi"
	@mkdir -p ~/.pi/agent/skills
	@for dir in .pi/agent/skills/*/; do \
		name=$$(basename "$$dir"); \
		$(STEP) "$$name skill → ~/.pi/agent/skills/$$name/" rsync -a --delete "$$dir" "$$HOME/.pi/agent/skills/$$name/" || exit 1; \
	done
	@PI_VERSION_CHECK_TIMEOUT=$(PI_VERSION_CHECK_TIMEOUT) bash scripts/install-pi-cli.sh
	@$(STEP) "settings.json → ~/.pi/agent/settings.json" cp .pi/agent/settings.json ~/.pi/agent/settings.json
	@$(STEP) "auto-suggest.json → ~/.pi/agent/auto-suggest.json" cp .pi/agent/auto-suggest.json ~/.pi/agent/auto-suggest.json
	@PI_INSTALL_JOBS=$(PI_INSTALL_JOBS) PKG_TIMEOUT=$(PKG_TIMEOUT) node scripts/install-pi-packages.mjs $(PI_PACKAGES)
	@mkdir -p ~/.pi/agent/themes
	@$(STEP) "AGENTS.md → ~/.pi/agent/AGENTS.md" cp .agents/AGENTS.md ~/.pi/agent/AGENTS.md
	@$(STEP) "hooks.json → ~/.pi/agent/hooks.json" cp .pi/agent/hooks.json ~/.pi/agent/hooks.json
ifeq ($(PI_MODELS),true)
	@$(STEP) "models.json → ~/.pi/agent/models.json" cp .pi/agent/models.json ~/.pi/agent/models.json
else
	@$(STEP) --skip "models.json: pass PI_MODELS=true to install"
endif
	@$(STEP) "keybindings.json → ~/.pi/agent/keybindings.json" cp .pi/agent/keybindings.json ~/.pi/agent/keybindings.json
	@$(STEP) "nord-contrast.json → ~/.pi/agent/themes/" cp .pi/agent/themes/nord-contrast.json ~/.pi/agent/themes/nord-contrast.json
	@$(OPINJECT) "mcp.json → ~/.pi/agent/mcp.json" .pi/agent/mcp.json.tmpl ~/.pi/agent/mcp.json

# Regenerate .claude/rules/{go,make,markdown,mermaid,python,sql,spec-delta}.md from
# their canonical skills. The skill SKILL.md bodies are the single source of
# truth; rules differ only by frontmatter (paths: globs) and relative links
# rewritten to go through the skills symlink. Run this after editing a
# conventions-* or spec-delta skill and before committing, since the rules are
# committed.
rules:
	@$(STEP) --section "Rules"
	@$(STEP) "Regenerated .claude/rules/ from skills" bash .claude/scripts/gen-rules.sh

# Claude reads ~/.claude. Skills are NOT copied — they live in ~/.agents/skills
# and ~/.claude/skills is a symlink to them (single source of truth). Only the
# Claude-only assets (CLAUDE.md pointer, rules, agents, scripts) are copied.
# Rules are regenerated first so the installed copies match the skills.
#
# settings.json holds the AWS Bedrock account ID, so it's committed as a
# template (settings.json.tmpl) with a 1Password secret reference in place of
# the ID. scripts/op-inject.sh interpolates it into the installed file,
# skipping gracefully without Fastly 1Password access.
#
# ~/.claude.json holds many settings we don't manage, so scripts/install-claude-json.sh
# merges only our mcpServers into it; that script documents the merge rules and
# needs jq, so the merge is skipped when jq is missing.
install-claude: install-agents rules install-tools
	@$(MAKE) --no-print-directory install-claude-section

install-claude-section:
	@$(STEP) --section "Claude"
	@mkdir -p ~/.claude
	@$(STEP) "CLAUDE.md → ~/.claude/CLAUDE.md" cp .claude/CLAUDE.md ~/.claude/CLAUDE.md
	@$(STEP) "rules/ → ~/.claude/rules/" rsync -a --delete .claude/rules/ ~/.claude/rules/
	@$(STEP) "agents/ → ~/.claude/agents/" cp -r .claude/agents/ ~/.claude/agents/
	@$(STEP) "scripts/ → ~/.claude/scripts/" cp -r .claude/scripts/ ~/.claude/scripts/
	@$(STEP) "plugins/ → ~/.claude/mods/ (mods; see .claude/plugins/README.md)" rsync -a --delete --exclude='/README.md' --exclude='.claude-plugin/types/' --exclude='tsconfig.json' .claude/plugins/ ~/.claude/mods/
	@rm -rf ~/.claude/skills
	@$(STEP) "~/.claude/skills → ~/.agents/skills (symlink)" ln -s ~/.agents/skills ~/.claude/skills
	@$(OPINJECT) "settings.json → ~/.claude/settings.json" .claude/settings.json.tmpl ~/.claude/settings.json
	@if ! command -v op >/dev/null; then \
		$(STEP) --skip "mcpServers → ~/.claude.json: 1Password CLI (op) not found"; \
	elif ! $(OPINJECT) --check; then \
		$(STEP) --skip "mcpServers → ~/.claude.json: no Fastly 1Password access"; \
	elif [ -f ~/.claude.json ] && ! command -v jq >/dev/null; then \
		$(STEP) --skip "mcpServers → ~/.claude.json: jq not found"; \
	else \
		$(STEP) "mcpServers → ~/.claude.json" bash scripts/install-claude-json.sh || exit 1; \
	fi

# Gemini CLI reads ~/.gemini; the Antigravity CLI reads ~/.gemini/antigravity-cli.
# Each part is a no-op when its directory is absent, so the target works on
# machines where only one (or neither) is installed.
#
# Both settings.json files hold a 1Password secret reference — the portal MCP
# URL for ~/.gemini, the Google VertexAI project ID for antigravity — so both
# are templated (settings.json.tmpl). scripts/op-inject.sh interpolates them
# into the installed files, skipping gracefully without Fastly 1Password access.
install-gemini:
	@$(STEP) --section "Gemini"
	@if [ -d ~/.gemini ]; then \
		$(OPINJECT) "settings.json → ~/.gemini/settings.json" .gemini/settings.json.tmpl ~/.gemini/settings.json; \
	else \
		$(STEP) --skip "settings.json: ~/.gemini does not exist"; \
	fi
	@if [ -d ~/.gemini ] && [ -d ~/.pi/agent/git/github.com/fastly/agent-skills-internal ]; then \
		$(STEP) "Fastly internal skills → ~/.gemini/skills/ (symlinks)" \
			bash -c 'mkdir -p ~/.gemini/skills && find ~/.pi/agent/git/github.com/fastly/agent-skills-internal/plugins -type f -name "SKILL.md" -exec dirname {} + | while read -r dir; do ln -sfn "$$dir" ~/.gemini/skills/"$$(basename "$$dir")"; done' || exit 1; \
	elif [ -d ~/.gemini ] && git ls-remote -h git@github.com:fastly/agent-skills-internal.git HEAD >/dev/null 2>&1; then \
		$(STEP) "Fastly internal skills (npx skills)" \
			npx -y skills add git@github.com:fastly/agent-skills-internal.git --skill '*' -g -y || exit 1; \
	else \
		$(STEP) --skip "Fastly internal skills: no access or source directory found"; \
	fi
	@if [ -d ~/.gemini/antigravity-cli ]; then \
		$(STEP) "statusline.sh → ~/.gemini/antigravity-cli/" cp .gemini/antigravity-cli/statusline.sh ~/.gemini/antigravity-cli/statusline.sh || exit 1; \
		$(OPINJECT) "settings.json → ~/.gemini/antigravity-cli/" .gemini/antigravity-cli/settings.json.tmpl ~/.gemini/antigravity-cli/settings.json; \
	else \
		$(STEP) --skip "statusline: ~/.gemini/antigravity-cli does not exist"; \
	fi

# Copilot CLI reads ~/.copilot. Only copy the statusline and settings.json when
# ~/.copilot/scripts already exists, so the target is a no-op when Copilot isn't
# installed. settings.json holds no secrets, so it's committed verbatim.
# mcp-config.json is templated because it holds the Context7 API key;
# scripts/op-inject.sh bakes it in, skipping gracefully without Fastly
# 1Password access.
install-copilot:
	@$(STEP) --section "Copilot"
	@if [ -d ~/.copilot/scripts ]; then \
		$(STEP) "statusline.sh → ~/.copilot/scripts/" cp .copilot/scripts/statusline.sh ~/.copilot/scripts/statusline.sh || exit 1; \
		$(STEP) "settings.json → ~/.copilot/settings.json" cp .copilot/settings.json ~/.copilot/settings.json || exit 1; \
	else \
		$(STEP) --skip "statusline and settings.json: ~/.copilot/scripts does not exist"; \
	fi
	@if [ -d ~/.copilot ]; then \
		$(OPINJECT) "mcp-config.json → ~/.copilot/" .copilot/mcp-config.json.tmpl ~/.copilot/mcp-config.json; \
	else \
		$(STEP) --skip "mcp-config.json: ~/.copilot does not exist"; \
	fi

# OpenCode keeps configuration and model preferences in separate XDG
# directories. config.json is templated because it contains the Context7 API
# key; the other files contain no secrets and are copied verbatim.
install-opencode:
	@$(STEP) --section "OpenCode"
	@mkdir -p ~/.config/opencode ~/.local/state/opencode
	@$(STEP) "tui.json → ~/.config/opencode/tui.json" cp .config/opencode/tui.json ~/.config/opencode/tui.json
	@$(STEP) "model.json → ~/.local/state/opencode/model.json" cp .local/state/opencode/model.json ~/.local/state/opencode/model.json
	@$(OPINJECT) "config.json → ~/.config/opencode/config.json" .config/opencode/config.json.tmpl ~/.config/opencode/config.json

# Codex CLI reads ~/.codex. Both config.toml and hooks.json contain no secrets
# and are copied verbatim.
install-codex:
	@$(STEP) --section "Codex"
	@mkdir -p ~/.codex
	@$(STEP) "config.toml → ~/.codex/config.toml" cp .codex/config.toml ~/.codex/config.toml
	@$(STEP) "hooks.json → ~/.codex/hooks.json" cp .codex/hooks.json ~/.codex/hooks.json

# Google Workspace MCP server (Calendar, Drive, Docs, Sheets, Slides, Gmail,
# Chat). dist/index.js is an unmodified Apache-2.0 prebuilt bundle of upstream
# gemini-cli-extensions/workspace (see mcp/google-workspace/NOTICE). Copied to a
# stable, username-free location every agent's MCP config points at via
# $HOME. Runtime OAuth token files live only in the destination and are never
# overwritten, since they are absent from the source tree.
#
# The vendored bundle is only *checked* against the latest upstream stable
# release here, never replaced: applying an update rewrites tracked files, and
# an install has no business leaving the working tree dirty. An outdated bundle
# prints a line pointing at update-google-workspace-mcp, which you run when
# you're ready to review and commit the bump.
install-google-workspace-mcp:
	@$(STEP) --section "Google Workspace MCP"
	@bash scripts/workspace-mcp.sh check
	@mkdir -p ~/.local/share/google-workspace-mcp
	@$(STEP) "mcp/google-workspace/ → ~/.local/share/google-workspace-mcp/" cp -r mcp/google-workspace/ ~/.local/share/google-workspace-mcp/
	@$(STEP) "launch.sh made executable" chmod +x ~/.local/share/google-workspace-mcp/launch.sh

# Compare the vendored Google Workspace bundle against the latest upstream
# stable release, and pull a newer one in when there is one. update rewrites
# dist/index.js and the ref recorded in gemini-extension.json, NOTICE, and the
# directory README — review the diff and commit it. Pass ARGS=--force to
# re-download the release already vendored.
check-google-workspace-mcp:
	@$(STEP) --section "Google Workspace MCP"
	@bash scripts/workspace-mcp.sh check

update-google-workspace-mcp:
	@$(STEP) --section "Google Workspace MCP"
	@bash scripts/workspace-mcp.sh update $(ARGS)

.PHONY: check-agent-check
check-agent-check:
	@node --test scripts/tests/agent-check.test.mjs

.PHONY: check-rules
check-rules:
	@node --test .claude/scripts/tests/gen-rules.test.mjs

.PHONY: check-install
check-install:
	@node --test scripts/tests/install.test.mjs scripts/tests/install-pi-packages.test.mjs scripts/tests/install-pi-cli.test.mjs

.PHONY: check-skill-costs
check-skill-costs:
	@node --test .claude/scripts/tests/skill-costs.test.mjs

.PHONY: check-skills
check-skills:
	@node --test scripts/tests/check-skills.test.mjs
	@node scripts/check-skills.mjs

.PHONY: check-code-review
check-code-review:
	@node --test .agents/skills/code-review/tests/contracts.test.mjs

.PHONY: check-mermaid
check-mermaid:
	@PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s .agents/skills/conventions-mermaid/scripts -p 'test_*.py'

.PHONY: check-pr-monitor
check-pr-monitor:
	@node --test .agents/skills/pr-monitor/tests/pr-state.test.mjs

.PHONY: check-papercut
check-papercut:
	@node --test .agents/skills/papercut-log/tests/log-papercut.test.mjs

.PHONY: check-execute-plan
check-execute-plan:
	@node --test .agents/skills/execute-plan/tests/contracts.test.mjs

.PHONY: check-spec-writing
# Check evaluation fixtures, not the skills' generated prose; cold evals run separately.
check-spec-writing:
	@node --test .agents/skills/to-spec/tests/cases.test.mjs

# Validate active PDD project documents, project specs, plans, and living capability specs.
check-specs: check-spec-writing
	@bash scripts/test-validate-specs.sh
	@bash scripts/validate-specs.sh

# Swival (Bedrock agent) config and its SSO helper. Both are copied verbatim:
# the helper reads AWS_BEDROCK_SSO_SESSION from the environment.
install-swival:
	@$(STEP) --section "Swival"
	@mkdir -p ~/.config/swival/scripts
	@$(STEP) "config.toml → ~/.config/swival/config.toml" cp .config/swival/config.toml ~/.config/swival/config.toml
	@$(STEP) "bedrock_sso.sh → ~/.config/swival/scripts/" cp .config/swival/scripts/bedrock_sso.sh ~/.config/swival/scripts/bedrock_sso.sh

install:
	@bash scripts/install.sh
