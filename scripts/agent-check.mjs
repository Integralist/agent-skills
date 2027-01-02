#!/usr/bin/env node
// Layered quality-check runner (project targets first, conventions-* fallbacks
// second) for skills and automatic Pi/Claude hooks. Zero external dependencies.

import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const CACHE_DIR = join(tmpdir(), "agent-check-cache");
const CACHE_TTL_MS = 10 * 60 * 1000;

const AGENT_MD_BASENAMES = new Set(["AGENTS.md", "CLAUDE.md", "GEMINI.md"]);

const GOLANGCI_CONFIG_NAMES = [
  ".golangci.yml",
  ".golangci.yaml",
  ".golangci.toml",
  ".golangci.json",
];

const MARKDOWNLINT_CONFIG_NAMES = [
  ".markdownlint.json",
  ".markdownlint.jsonc",
  ".markdownlint.yaml",
  ".markdownlint.yml",
  ".markdownlint-cli2.jsonc",
  ".markdownlint-cli2.yaml",
  ".markdownlint-cli2.cjs",
];

// Pinned global tool bootstrap recipes matching conventions-* skills.
export const TOOL_INSTALL_RECIPES = {
  "golangci-lint": {
    bin: "golangci-lint",
    command:
      'GOLANGCI_LINT_VERSION=v2.15.0 && curl -sSfL "https://raw.githubusercontent.com/golangci/golangci-lint/${GOLANGCI_LINT_VERSION}/install.sh" | sh -s -- -b "$(go env GOPATH)/bin" "${GOLANGCI_LINT_VERSION}"',
  },
  errortype: {
    bin: "errortype",
    command: "go install fillmore-labs.com/errortype@v0.0.13",
  },
  gohawk: {
    bin: "gohawk",
    command: "go install github.com/kojah/gohawk@v0.8.1",
  },
  govulncheck: {
    bin: "govulncheck",
    command: "go install golang.org/x/vuln/cmd/govulncheck@v1.9.0",
  },
  ruff: {
    bin: "ruff",
    command: "brew install ruff || uv tool install ruff",
  },
  mypy: {
    bin: "mypy",
    command: "uv tool install mypy || pipx install mypy",
  },
  checkmake: {
    bin: "checkmake",
    command: "brew install checkmake || go install github.com/mrtazz/checkmake/cmd/checkmake@latest",
  },
  markdownlint: {
    bin: "markdownlint",
    command: "brew install markdownlint-cli || npm install -g markdownlint-cli",
  },
  mdformat: {
    bin: "mdformat",
    command: "pipx install mdformat && pipx inject mdformat mdformat-gfm mdformat-frontmatter",
  },
};

export function parseArgs(argv) {
  const opts = {
    mode: "check",
    scope: "auto",
    base: null,
    files: [],
    cwd: process.cwd(),
    json: false,
    dryRun: false,
    noCache: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--fix") opts.mode = "fix";
    else if (arg === "--check") opts.mode = "check";
    else if (arg === "--plan") opts.mode = "plan";
    else if (arg === "--install-tools") opts.mode = "install-tools";
    else if (arg === "--hook-post-edit") opts.mode = "hook-post-edit";
    else if (arg === "--hook-pre-commit") opts.mode = "hook-pre-commit";
    else if (arg === "--staged") opts.scope = "staged";
    else if (arg === "--json") opts.json = true;
    else if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--no-cache") opts.noCache = true;
    else if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg.startsWith("--base=")) {
      opts.scope = "base";
      opts.base = arg.slice("--base=".length);
    } else if (arg === "--base" && argv[i + 1]) {
      opts.scope = "base";
      opts.base = argv[++i];
    } else if (arg.startsWith("--cwd=")) {
      opts.cwd = resolve(arg.slice("--cwd=".length));
    } else if (arg === "--cwd" && argv[i + 1]) {
      opts.cwd = resolve(argv[++i]);
    } else if (arg === "--files") {
      opts.scope = "files";
      while (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
        opts.files.push(argv[++i]);
      }
    } else if (!arg.startsWith("--")) {
      opts.scope = "files";
      opts.files.push(arg);
    }
  }

  return opts;
}

export function isAgentMarkdown(relPath) {
  const normalized = relPath.replace(/\\/g, "/");
  const base = basename(normalized);
  if (AGENT_MD_BASENAMES.has(base)) return true;
  if (/(^|\/)skills\//.test(normalized)) return true;
  if (/(^|\/)prompts\//.test(normalized)) return true;
  return false;
}

export function classifyFile(relPath) {
  const normalized = relPath.replace(/\\/g, "/");
  const base = basename(normalized);
  const ext = extname(base).toLowerCase();

  if (ext === ".go") return { kind: "go", isAgentMarkdown: false };
  if (ext === ".py") return { kind: "python", isAgentMarkdown: false };
  if (base === "Makefile" || base === "GNUmakefile" || ext === ".mk") {
    return { kind: "make", isAgentMarkdown: false };
  }
  if (ext === ".md") {
    return { kind: "markdown", isAgentMarkdown: isAgentMarkdown(normalized) };
  }
  return { kind: "other", isAgentMarkdown: false };
}

export function parseMakefile(content) {
  const targets = new Map();
  let hasDiffVar = false;
  let hasFixVar = false;

  for (const line of content.split("\n")) {
    if (/^\s*DIFF\s*[?:]?=/.test(line)) hasDiffVar = true;
    if (/^\s*FIX\s*[?:]?=/.test(line)) hasFixVar = true;

    const targetMatch = line.match(/^([A-Za-z0-9_.-]+)\s*:(?!=)(.*)$/);
    if (!targetMatch) continue;
    const name = targetMatch[1];
    if (name.startsWith(".") || name.includes("%")) continue;
    const rest = targetMatch[2] || "";
    const commentMatch = rest.match(/##\s*(.+)$/);
    const existing = targets.get(name) || { name, description: "" };
    if (commentMatch && !existing.description) {
      existing.description = commentMatch[1].trim();
    }
    targets.set(name, existing);
  }

  return { targets, hasDiffVar, hasFixVar };
}

export function defaultCommandExists(bin) {
  const result = spawnSync("sh", ["-c", 'command -v "$1" >/dev/null 2>&1', "--", bin], {
    stdio: "ignore",
  });
  return result.status === 0;
}

export function defaultRunCommand(cmd, args, cwd) {
  const result = spawnSync(cmd, args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout || "",
    stderr: result.stderr || (result.error ? String(result.error) : ""),
  };
}

function gitRun(args, cwd, runCmd = defaultRunCommand) {
  return runCmd("git", args, cwd);
}

export function resolveGitBase(cwd, runCmd = defaultRunCommand) {
  for (const ref of ["@{upstream}", "origin/main", "origin/master", "main", "master", "HEAD"]) {
    const check = gitRun(["rev-parse", "--verify", "--quiet", ref], cwd, runCmd);
    if (check.status === 0) return ref;
  }
  return null;
}

export function collectChangedFiles(cwd, opts, runCmd = defaultRunCommand) {
  let rawFiles = [];
  if (opts.scope === "files") {
    rawFiles = opts.files.map((f) => (isAbsolute(f) ? relative(cwd, f) : f));
  } else if (opts.scope === "staged") {
    const res = gitRun(["diff", "--cached", "--name-only", "--diff-filter=ACMR"], cwd, runCmd);
    if (res.status === 0) rawFiles = res.stdout.split("\n").filter(Boolean);
  } else if (opts.scope === "base" && opts.base) {
    const res = gitRun(["diff", "--name-only", "--diff-filter=ACMR", opts.base], cwd, runCmd);
    if (res.status === 0) rawFiles = res.stdout.split("\n").filter(Boolean);
  } else {
    const tracked = gitRun(["diff", "--name-only", "--diff-filter=ACMR", "HEAD"], cwd, runCmd);
    const staged = gitRun(["diff", "--cached", "--name-only", "--diff-filter=ACMR"], cwd, runCmd);
    const untracked = gitRun(["ls-files", "--others", "--exclude-standard"], cwd, runCmd);
    const combined = new Set();
    for (const res of [tracked, staged, untracked]) {
      if (res.status === 0) {
        for (const f of res.stdout.split("\n").filter(Boolean)) combined.add(f);
      }
    }
    rawFiles = [...combined];
  }

  return [...new Set(rawFiles)]
    .map((f) => f.replace(/\\/g, "/"))
    .filter((f) => existsSync(resolve(cwd, f)));
}

function wrapCommand(prefix, cmd, args) {
  if (!prefix || prefix.length === 0) return { cmd, args };
  return { cmd: prefix[0], args: [...prefix.slice(1), cmd, ...args] };
}

function pickMakefileTarget(targets, candidates) {
  for (const name of candidates) {
    if (targets.has(name)) return name;
  }
  return null;
}

export function detectProjectChecks(cwd, filesByKind, mode, deps = {}) {
  const commandExists = deps.commandExists || defaultCommandExists;
  const checks = [];
  const covered = new Set();

  const hasMise =
    (existsSync(join(cwd, ".mise.toml")) || existsSync(join(cwd, "mise.toml"))) &&
    commandExists("mise");
  const misePrefix = hasMise ? ["mise", "exec", "--"] : [];

  const kinds = Object.keys(filesByKind).filter((k) => filesByKind[k].length > 0);
  if (kinds.length === 0) return { checks, covered };

  const makefilePath = join(cwd, "Makefile");
  if (existsSync(makefilePath) && commandExists("make")) {
    const parsed = parseMakefile(readFileSync(makefilePath, "utf8"));
    const { targets, hasDiffVar } = parsed;

    // Language-specific targets first, then generic repo-wide targets.
    if (filesByKind.go?.length > 0) {
      const fmtTarget = pickMakefileTarget(targets, [
        ...(mode === "check" ? ["go-fmt-check", "fmt-check", "format-check"] : []),
        "go-fmt",
        "go-format",
        "fmt",
        "format",
      ]);
      if (fmtTarget) {
        const isCheckTarget = fmtTarget.includes("check");
        if (mode === "fix") {
          checks.push({
            layer: 1,
            kind: "go",
            phase: "format",
            label: `make ${fmtTarget}`,
            ...wrapCommand(misePrefix, "make", [fmtTarget]),
          });
          covered.add("go:format");
        } else if (isCheckTarget || hasDiffVar) {
          const args = isCheckTarget ? [fmtTarget] : [fmtTarget, "DIFF=true"];
          checks.push({
            layer: 1,
            kind: "go",
            phase: "format",
            label: `make ${args.join(" ")}`,
            ...wrapCommand(misePrefix, "make", args),
          });
          covered.add("go:format");
        }
      }

      const lintTarget = pickMakefileTarget(targets, ["go-lint", "ci-lint", "lint"]);
      if (lintTarget) {
        checks.push({
          layer: 1,
          kind: "go",
          phase: "lint",
          label: `make ${lintTarget}`,
          ...wrapCommand(misePrefix, "make", [lintTarget]),
        });
        covered.add("go:lint");
      }
    }

    if (filesByKind.python?.length > 0) {
      const fmtTarget = pickMakefileTarget(targets, [
        ...(mode === "check" ? ["python-fmt-check", "python-format-check", "fmt-check", "format-check"] : []),
        "python-fmt",
        "python-format",
        "fmt",
        "format",
      ]);
      if (fmtTarget && (mode === "fix" || fmtTarget.includes("check") || hasDiffVar)) {
        const args =
          mode === "check" && !fmtTarget.includes("check") && hasDiffVar
            ? [fmtTarget, "DIFF=true"]
            : [fmtTarget];
        checks.push({
          layer: 1,
          kind: "python",
          phase: "format",
          label: `make ${args.join(" ")}`,
          ...wrapCommand(misePrefix, "make", args),
        });
        covered.add("python:format");
      }

      const lintTarget = pickMakefileTarget(targets, ["python-lint", "ci-lint", "lint"]);
      if (lintTarget) {
        checks.push({
          layer: 1,
          kind: "python",
          phase: "lint",
          label: `make ${lintTarget}`,
          ...wrapCommand(misePrefix, "make", [lintTarget]),
        });
        covered.add("python:lint");
      }
    }

    // Repo-specific skill linter (e.g. agent-skills Makefile).
    const touchedSkills = [...(filesByKind.markdown || []), ...(filesByKind.other || [])].some((f) =>
      /(^|\/)skills\//.test(f),
    );
    if (touchedSkills && targets.has("check-skills")) {
      checks.push({
        layer: 1,
        kind: "markdown",
        phase: "lint",
        label: "make check-skills",
        ...wrapCommand(misePrefix, "make", ["check-skills"]),
      });
    }

    if (filesByKind.markdown?.length > 0) {
      const mdLint = pickMakefileTarget(targets, ["markdown-lint", "md-lint", "lint-md"]);
      if (mdLint) {
        checks.push({
          layer: 1,
          kind: "markdown",
          phase: "lint",
          label: `make ${mdLint}`,
          ...wrapCommand(misePrefix, "make", [mdLint]),
        });
        covered.add("markdown:lint");
      }
    }

    if (filesByKind.make?.length > 0) {
      const makeLint = pickMakefileTarget(targets, ["make-lint", "lint-make"]);
      if (makeLint) {
        checks.push({
          layer: 1,
          kind: "make",
          phase: "lint",
          label: `make ${makeLint}`,
          ...wrapCommand(misePrefix, "make", [makeLint]),
        });
        covered.add("make:lint");
      }
    }
  } else if (existsSync(join(cwd, "package.json"))) {
    try {
      const pkg = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
      const scripts = pkg.scripts || {};
      const runner = commandExists("npm") ? "npm" : null;
      if (runner) {
        if (mode === "fix" && scripts.format) {
          checks.push({
            layer: 1,
            kind: "other",
            phase: "format",
            label: "npm run format",
            cmd: "npm",
            args: ["run", "format"],
          });
        } else if (mode === "check" && scripts["format:check"]) {
          checks.push({
            layer: 1,
            kind: "other",
            phase: "format",
            label: "npm run format:check",
            cmd: "npm",
            args: ["run", "format:check"],
          });
        }
        if (scripts.lint) {
          checks.push({
            layer: 1,
            kind: "other",
            phase: "lint",
            label: "npm run lint",
            cmd: "npm",
            args: ["run", "lint"],
          });
        }
      }
    } catch {
      // Ignore malformed package.json
    }
  }

  // Deduplicate identical Layer 1 commands (e.g. both Go and Python mapping to `make ci-lint`).
  const seen = new Set();
  const deduped = [];
  for (const check of checks) {
    const key = `${check.cmd} ${check.args.join(" ")}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(check);
    }
  }

  return { checks: deduped, covered };
}

function goModHasTool(cwd, modulePath) {
  const goModPath = join(cwd, "go.mod");
  if (!existsSync(goModPath)) return false;
  const content = readFileSync(goModPath, "utf8");
  return content.includes(modulePath);
}

function findGolangciConfig(cwd, homeDir = homedir()) {
  for (const name of GOLANGCI_CONFIG_NAMES) {
    if (existsSync(join(cwd, name))) return { path: join(cwd, name), isGlobal: false };
  }
  const globalCfg = join(homeDir, ".golangci.yml");
  if (existsSync(globalCfg)) return { path: globalCfg, isGlobal: true };
  return null;
}

function uniqueGoPackageDirs(goFiles) {
  const dirs = new Set();
  for (const file of goFiles) {
    const d = dirname(file);
    dirs.add(d === "." ? "." : `./${d}`);
  }
  return [...dirs].sort();
}

export function detectConventionChecks(cwd, filesByKind, covered, mode, options = {}, deps = {}) {
  const commandExists = deps.commandExists || defaultCommandExists;
  const homeDir = deps.homeDir || homedir();
  const checks = [];
  const missingTools = new Set();

  const hasMise =
    (existsSync(join(cwd, ".mise.toml")) || existsSync(join(cwd, "mise.toml"))) &&
    commandExists("mise");
  const misePrefix = hasMise ? ["mise", "exec", "--"] : [];

  // Go
  if (filesByKind.go?.length > 0) {
    const goFiles = filesByKind.go;
    const goPkgs = uniqueGoPackageDirs(goFiles);
    const cfg = findGolangciConfig(cwd, homeDir);
    const cfgArgs = cfg?.isGlobal ? ["-c", cfg.path] : [];
    const hasGoMod = existsSync(join(cwd, "go.mod"));

    if (!covered.has("go:format")) {
      if (hasGoMod && commandExists("golangci-lint")) {
        const args = ["fmt", ...cfgArgs, ...(mode === "check" ? ["--diff"] : []), ...goFiles];
        checks.push({
          layer: 2,
          kind: "go",
          phase: "format",
          label: `golangci-lint ${args.join(" ")}`,
          ...wrapCommand(misePrefix, "golangci-lint", args),
        });
      } else if (commandExists("gofmt")) {
        const args = mode === "check" ? ["-l", ...goFiles] : ["-w", ...goFiles];
        checks.push({
          layer: 2,
          kind: "go",
          phase: "format",
          label: `gofmt ${args.join(" ")}`,
          cmd: "gofmt",
          args,
          failOnStdout: mode === "check",
        });
        if (hasGoMod) missingTools.add("golangci-lint");
      } else {
        missingTools.add("golangci-lint");
      }
    }

    if (!covered.has("go:lint")) {
      if (hasGoMod && commandExists("golangci-lint")) {
        const baseArgs = options.baseRev ? [`--new-from-rev=${options.baseRev}`] : [];
        const args = ["run", ...cfgArgs, ...baseArgs, ...goPkgs];
        checks.push({
          layer: 2,
          kind: "go",
          phase: "lint",
          label: `golangci-lint ${args.join(" ")}`,
          ...wrapCommand(misePrefix, "golangci-lint", args),
        });
      } else if (hasGoMod) {
        missingTools.add("golangci-lint");
      }

      if (hasGoMod && commandExists("go")) {
        const standaloneGoTools = [
          { name: "errortype", mod: "fillmore-labs.com/errortype" },
          { name: "gohawk", mod: "github.com/kojah/gohawk" },
          { name: "govulncheck", mod: "golang.org/x/vuln/cmd/govulncheck" },
        ];
        for (const tool of standaloneGoTools) {
          if (goModHasTool(cwd, tool.mod)) {
            checks.push({
              layer: 2,
              kind: "go",
              phase: "lint",
              label: `go tool ${tool.name} ${goPkgs.join(" ")}`,
              ...wrapCommand(misePrefix, "go", ["tool", tool.name, ...goPkgs]),
            });
          } else if (commandExists(tool.name)) {
            checks.push({
              layer: 2,
              kind: "go",
              phase: "lint",
              label: `${tool.name} ${goPkgs.join(" ")}`,
              ...wrapCommand(misePrefix, tool.name, goPkgs),
            });
          } else {
            missingTools.add(tool.name);
          }
        }
      }
    }
  }

  // Python
  if (filesByKind.python?.length > 0) {
    const pyFiles = filesByKind.python;
    const useUv =
      (existsSync(join(cwd, "uv.lock")) || existsSync(join(cwd, "pyproject.toml"))) &&
      commandExists("uv");
    const pyPrefix = useUv ? ["uv", "run"] : misePrefix;

    if (!covered.has("python:format")) {
      if (commandExists("ruff")) {
        const args = ["format", ...(mode === "check" ? ["--check"] : []), ...pyFiles];
        checks.push({
          layer: 2,
          kind: "python",
          phase: "format",
          label: `ruff ${args.join(" ")}`,
          ...wrapCommand(misePrefix, "ruff", args),
        });
      } else {
        missingTools.add("ruff");
      }
    }

    if (!covered.has("python:lint")) {
      if (commandExists("ruff")) {
        const args = ["check", ...(mode === "fix" ? ["--fix"] : []), ...pyFiles];
        checks.push({
          layer: 2,
          kind: "python",
          phase: "lint",
          label: `ruff ${args.join(" ")}`,
          filterChangedLines: true,
          ...wrapCommand(misePrefix, "ruff", args),
        });
      } else {
        missingTools.add("ruff");
      }

      if (existsSync(join(cwd, "pyrightconfig.json")) && commandExists("pyright")) {
        checks.push({
          layer: 2,
          kind: "python",
          phase: "lint",
          label: `pyright ${pyFiles.join(" ")}`,
          filterChangedLines: true,
          ...wrapCommand(pyPrefix, "pyright", pyFiles),
        });
      } else if (commandExists("mypy")) {
        checks.push({
          layer: 2,
          kind: "python",
          phase: "lint",
          label: `mypy ${pyFiles.join(" ")}`,
          filterChangedLines: true,
          ...wrapCommand(pyPrefix, "mypy", pyFiles),
        });
      } else {
        missingTools.add("mypy");
      }
    }
  }

  // Makefile
  if (filesByKind.make?.length > 0 && !covered.has("make:lint")) {
    if (commandExists("checkmake")) {
      const cfg = join(homeDir, ".config", "checkmake.ini");
      const cfgArgs = existsSync(cfg) ? ["--config", cfg] : [];
      const fmtArgs = ["--format={{.FileName}}:{{.LineNumber}}: {{.Rule}} {{.Violation}}"];
      for (const mkFile of filesByKind.make) {
        const args = [...cfgArgs, ...fmtArgs, mkFile];
        checks.push({
          layer: 2,
          kind: "make",
          phase: "lint",
          label: `checkmake ${[...cfgArgs, mkFile].join(" ")}`,
          filterChangedLines: true,
          cmd: "checkmake",
          args,
        });
      }
    } else {
      missingTools.add("checkmake");
    }
  }

  // Markdown
  if (filesByKind.markdown?.length > 0) {
    const allMd = filesByKind.markdown;
    const formattableMd = allMd.filter((f) => !isAgentMarkdown(f));
    const hasRepoMdLintCfg = MARKDOWNLINT_CONFIG_NAMES.some((n) => existsSync(join(cwd, n)));

    if (!covered.has("markdown:format") && formattableMd.length > 0) {
      if (commandExists("mdformat")) {
        const args = ["--number", ...(mode === "check" ? ["--check"] : []), ...formattableMd];
        checks.push({
          layer: 2,
          kind: "markdown",
          phase: "format",
          label: `mdformat ${args.join(" ")}`,
          cmd: "mdformat",
          args,
        });
      } else {
        missingTools.add("mdformat");
      }
    }

    if (!covered.has("markdown:lint")) {
      if (commandExists("markdownlint")) {
        checks.push({
          layer: 2,
          kind: "markdown",
          phase: "lint",
          label: `markdownlint ${allMd.join(" ")}`,
          filterChangedLines: true,
          skipMd041OnSkills: !hasRepoMdLintCfg,
          cmd: "markdownlint",
          args: allMd,
        });
      } else {
        missingTools.add("markdownlint");
      }
    }
  }

  return { checks, missingTools: [...missingTools].sort() };
}

export function buildPlan(cwd, files, mode, options = {}, deps = {}) {
  const filesByKind = { go: [], python: [], make: [], markdown: [], other: [] };
  for (const file of files) {
    const { kind } = classifyFile(file);
    filesByKind[kind].push(file);
  }

  const project = detectProjectChecks(cwd, filesByKind, mode, deps);
  const conv = detectConventionChecks(cwd, filesByKind, project.covered, mode, options, deps);

  return {
    cwd,
    mode,
    files,
    filesByKind,
    checks: [...project.checks, ...conv.checks],
    missingTools: conv.missingTools,
  };
}

function getCachePath(cwd, treeHash, mode) {
  const key = createHash("sha256").update(`${cwd}\0${treeHash}\0${mode}`).digest("hex");
  return join(CACHE_DIR, `${key}.json`);
}

function readStagedCache(cwd, treeHash, mode) {
  try {
    const p = getCachePath(cwd, treeHash, mode);
    if (!existsSync(p)) return null;
    const st = statSync(p);
    if (Date.now() - st.mtimeMs > CACHE_TTL_MS) return null;
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

function writeStagedCache(cwd, treeHash, mode, payload) {
  try {
    mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(getCachePath(cwd, treeHash, mode), JSON.stringify(payload), "utf8");
  } catch {
    // Non-fatal cache write failure
  }
}

export function parseUnifiedDiffLines(diffText) {
  const changed = new Map();
  let currentFile = null;

  for (const line of diffText.split("\n")) {
    if (line.startsWith("+++ b/")) {
      currentFile = line.slice("+++ b/".length).replace(/\\/g, "/");
      if (!changed.has(currentFile)) changed.set(currentFile, new Set());
    } else if (currentFile && line.startsWith("@@ ")) {
      const m = line.match(/\+(\d+)(?:,(\d+))?/);
      if (!m) continue;
      const start = Number(m[1]);
      const count = m[2] === undefined ? 1 : Number(m[2]);
      const lines = changed.get(currentFile);
      for (let ln = start; ln < start + count; ln++) lines.add(ln);
    }
  }

  return changed;
}

export function collectChangedLines(cwd, opts, runCmd = defaultRunCommand) {
  if (opts.scope === "files") return null;

  const diffArgs =
    opts.scope === "staged"
      ? ["diff", "--cached", "-U0"]
      : opts.scope === "base" && opts.base
        ? ["diff", "-U0", opts.base]
        : ["diff", "-U0", "HEAD"];

  const diffRes = gitRun(diffArgs, cwd, runCmd);
  const changed = diffRes.status === 0 ? parseUnifiedDiffLines(diffRes.stdout) : new Map();

  if (opts.scope !== "staged" && opts.scope !== "base") {
    const untracked = gitRun(["ls-files", "--others", "--exclude-standard"], cwd, runCmd);
    if (untracked.status === 0) {
      for (const f of untracked.stdout.split("\n").filter(Boolean)) {
        changed.set(f.replace(/\\/g, "/"), "ALL");
      }
    }
  }
  return changed;
}

export function filterDiagnostics(output, changedLines, { skipMd041OnSkills = false } = {}) {
  const kept = [];
  let parsedCount = 0;

  for (const rawLine of output.split("\n")) {
    const match = rawLine.match(/^([^:\n]+):(\d+)(?::\d+)?[\s:]/);
    if (!match) continue;
    parsedCount += 1;
    const file = match[1].trim().replace(/^\.\//, "").replace(/\\/g, "/");
    const lineNum = Number(match[2]);
    if (skipMd041OnSkills && basename(file) === "SKILL.md" && /\bMD041\b/.test(rawLine)) {
      continue;
    }
    if (!changedLines) {
      kept.push(rawLine);
      continue;
    }
    const fileLines = changedLines.get(file);
    if (fileLines === "ALL" || fileLines?.has(lineNum)) {
      kept.push(rawLine);
    }
  }

  return { parsedCount, kept };
}

export function executePlan(plan, opts = {}, deps = {}) {
  const runCmd = deps.runCommand || defaultRunCommand;

  // Deduplicate repeated `--check --staged` calls on an identical staged index.
  let stagedTreeHash = null;
  if (opts.mode === "check" && opts.scope === "staged" && !opts.noCache) {
    const treeRes = gitRun(["write-tree"], plan.cwd, runCmd);
    if (treeRes.status === 0) {
      stagedTreeHash = treeRes.stdout.trim();
      const cached = readStagedCache(plan.cwd, stagedTreeHash, opts.mode);
      if (cached && cached.ok) {
        return { ...cached, cached: true };
      }
    }
  }

  const results = [];
  let failed = 0;
  const needsLineFilter = plan.checks.some((c) => c.filterChangedLines || c.skipMd041OnSkills);
  const changedLines = needsLineFilter ? collectChangedLines(plan.cwd, opts, runCmd) : null;

  for (const check of plan.checks) {
    const res = runCmd(check.cmd, check.args, plan.cwd);
    const stdoutFailed = Boolean(check.failOnStdout && res.stdout.trim().length > 0);
    let ok = res.status === 0 && !stdoutFailed;
    let stdout = res.stdout;
    let stderr = res.stderr;

    if (!ok && (check.filterChangedLines || check.skipMd041OnSkills)) {
      const combined = [stdout, stderr].filter(Boolean).join("\n");
      const { parsedCount, kept } = filterDiagnostics(combined, changedLines, {
        skipMd041OnSkills: check.skipMd041OnSkills,
      });
      // Fail closed if output was not line-based diagnostics (e.g. tool/config crash).
      if (parsedCount > 0) {
        ok = kept.length === 0;
        stdout = kept.join("\n");
        stderr = "";
      }
    }

    if (!ok) failed += 1;
    results.push({
      layer: check.layer,
      kind: check.kind,
      phase: check.phase,
      label: check.label,
      ok,
      status: ok ? 0 : stdoutFailed ? 1 : res.status,
      stdout,
      stderr,
    });
  }

  const summary = {
    ok: failed === 0,
    failed,
    total: results.length,
    cached: false,
    files: plan.files,
    results,
    missingTools: plan.missingTools,
  };

  if (summary.ok && stagedTreeHash && !opts.noCache) {
    writeStagedCache(plan.cwd, stagedTreeHash, opts.mode, summary);
  }

  return summary;
}

export function formatSummary(summary) {
  const lines = [];
  if (summary.cached) {
    lines.push("agent-check: clean (cached for current staged tree)");
  } else if (summary.total === 0) {
    lines.push("agent-check: no applicable checks for changed files");
  } else {
    for (const r of summary.results) {
      const tag = r.ok ? "PASS" : "FAIL";
      lines.push(`[${tag}] (L${r.layer}) ${r.label}`);
      if (!r.ok) {
        const output = [r.stdout.trim(), r.stderr.trim()].filter(Boolean).join("\n");
        if (output) lines.push(output);
      }
    }
  }

  if (summary.missingTools?.length > 0) {
    lines.push(
      `Missing tools (gaps): ${summary.missingTools.join(", ")} — run \`agent-check --install-tools\` to install.`,
    );
  }

  return lines.join("\n");
}

export function detectGitCommitOrPush(command) {
  if (!command || typeof command !== "string") return null;
  if (/\bAGENT_CHECK_SKIP=1\b/.test(command)) return null;

  const regex =
    /(?:^|[;&|]\s*|&&\s*|\|\|\s*)(?:[A-Z_][A-Z0-9_]*=\S+\s+)*git((?:\s+(?:-C\s+\S+|--git-dir(?:=\S+|\s+\S+)|--work-tree(?:=\S+|\s+\S+)))*)\s+(commit|push)\b/;
  const match = command.match(regex);
  if (!match) return null;

  const gitFlags = match[1] || "";
  const action = match[2];
  const dirMatch = gitFlags.match(/-C\s+("([^"]+)"|'([^']+)'|(\S+))/);
  const gitCwd = dirMatch ? dirMatch[2] || dirMatch[3] || dirMatch[4] : null;
  return { action, gitCwd };
}

export function handleHookPostEdit(stdinText, deps = {}) {
  let payload;
  try {
    payload = JSON.parse(stdinText || "{}");
  } catch {
    return { exitCode: 0, output: "" };
  }

  const rawPath =
    payload?.tool_input?.path ||
    payload?.tool_input?.file_path ||
    payload?.event?.input?.path ||
    payload?.event?.input?.file_path;
  if (!rawPath || typeof rawPath !== "string") return { exitCode: 0, output: "" };

  const cwd =
    payload?.cwd || process.env.PI_PROJECT_DIR || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const absPath = isAbsolute(rawPath) ? rawPath : resolve(cwd, rawPath);
  if (!existsSync(absPath)) return { exitCode: 0, output: "" };

  const relPath = relative(cwd, absPath).replace(/\\/g, "/");
  const { kind, isAgentMarkdown: skipMdFmt } = classifyFile(relPath);
  const commandExists = deps.commandExists || defaultCommandExists;
  const runCmd = deps.runCommand || defaultRunCommand;
  const homeDir = deps.homeDir || homedir();

  if (kind === "go") {
    if (existsSync(join(cwd, "go.mod")) && commandExists("golangci-lint")) {
      const cfg = findGolangciConfig(cwd, homeDir);
      const cfgArgs = cfg?.isGlobal ? ["-c", cfg.path] : [];
      runCmd("golangci-lint", ["fmt", ...cfgArgs, relPath], cwd);
    } else if (commandExists("gofmt")) {
      runCmd("gofmt", ["-w", relPath], cwd);
    }
  } else if (kind === "python" && commandExists("ruff")) {
    runCmd("ruff", ["format", relPath], cwd);
    runCmd("ruff", ["check", "--fix", relPath], cwd);
  } else if (kind === "markdown" && !skipMdFmt && commandExists("mdformat")) {
    runCmd("mdformat", ["--number", relPath], cwd);
  }

  return { exitCode: 0, output: "" };
}

export function handleHookPreCommit(stdinText, deps = {}) {
  if (process.env.AGENT_CHECK_SKIP === "1") {
    return { exitCode: 0, stdout: "", stderr: "" };
  }

  let payload;
  try {
    payload = JSON.parse(stdinText || "{}");
  } catch {
    return { exitCode: 0, stdout: "", stderr: "" };
  }

  const command = payload?.tool_input?.command || payload?.event?.input?.command || "";
  const detected = detectGitCommitOrPush(command);
  if (!detected) return { exitCode: 0, stdout: "", stderr: "" };

  const baseCwd =
    payload?.cwd || process.env.PI_PROJECT_DIR || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const cwd = detected.gitCwd ? resolve(baseCwd, detected.gitCwd) : baseCwd;
  const runCmd = deps.runCommand || defaultRunCommand;

  const isCommit = detected.action === "commit";
  const opts = isCommit
    ? { mode: "check", scope: "staged", base: null, noCache: false }
    : { mode: "check", scope: "base", base: resolveGitBase(cwd, runCmd), noCache: false };

  const files = collectChangedFiles(cwd, opts, runCmd);
  if (files.length === 0) return { exitCode: 0, stdout: "", stderr: "" };

  const baseRev = isCommit ? "HEAD" : opts.base;
  const plan = buildPlan(cwd, files, "check", { baseRev }, deps);
  const summary = executePlan(plan, opts, deps);

  if (summary.ok) {
    return { exitCode: 0, stdout: "", stderr: "" };
  }

  const report = [
    `agent-check blocked \`git ${detected.action}\` due to format/lint findings on changed lines.`,
    "Fix the findings below (or set AGENT_CHECK_SKIP=1 for an intentional exception):",
    "",
    formatSummary(summary),
  ].join("\n");

  return { exitCode: 2, stdout: "", stderr: report };
}

export function runInstallTools(dryRun, deps = {}) {
  const commandExists = deps.commandExists || defaultCommandExists;
  const runCmd = deps.runCommand || defaultRunCommand;
  const lines = [];
  let failed = 0;

  for (const [name, recipe] of Object.entries(TOOL_INSTALL_RECIPES)) {
    if (commandExists(recipe.bin)) {
      lines.push(`[OK] ${name} already installed`);
      continue;
    }
    if (dryRun) {
      lines.push(`[MISSING] ${name}: ${recipe.command}`);
      continue;
    }
    lines.push(`[INSTALL] ${name}: ${recipe.command}`);
    const res = runCmd("bash", ["-c", recipe.command], process.cwd());
    if (res.status !== 0) {
      failed += 1;
      lines.push(`[FAIL] ${name}: ${(res.stderr || res.stdout).trim()}`);
    } else {
      lines.push(`[DONE] ${name}`);
    }
  }

  return { exitCode: failed === 0 ? 0 : 1, output: lines.join("\n") };
}

function readStdinSync() {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

function usage() {
  return [
    "Usage: agent-check [--fix | --check | --plan | --install-tools | --hook-post-edit | --hook-pre-commit]",
    "                   [--staged | --base=<ref> | --files <paths...>] [--cwd=<dir>] [--json] [--no-cache]",
  ].join("\n");
}

export function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    process.stdout.write(`${usage()}\n`);
    return 0;
  }

  if (opts.mode === "install-tools") {
    const res = runInstallTools(opts.dryRun);
    process.stdout.write(`${res.output}\n`);
    return res.exitCode;
  }

  if (opts.mode === "hook-post-edit") {
    const res = handleHookPostEdit(readStdinSync());
    return res.exitCode;
  }

  if (opts.mode === "hook-pre-commit") {
    const res = handleHookPreCommit(readStdinSync());
    if (res.stderr) process.stderr.write(`${res.stderr}\n`);
    if (res.stdout) process.stdout.write(`${res.stdout}\n`);
    return res.exitCode;
  }

  const files = collectChangedFiles(opts.cwd, opts);
  const baseRev =
    opts.scope === "base" ? opts.base : opts.scope === "staged" ? "HEAD" : resolveGitBase(opts.cwd);
  const effectiveMode = opts.mode === "plan" ? "check" : opts.mode;
  const plan = buildPlan(opts.cwd, files, effectiveMode, { baseRev });

  if (opts.mode === "plan") {
    process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
    return 0;
  }

  const summary = executePlan(plan, opts);
  if (opts.json) {
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  } else {
    process.stdout.write(`${formatSummary(summary)}\n`);
  }
  return summary.ok ? 0 : 1;
}

const isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
})();

if (isMain) {
  process.exit(main());
}
