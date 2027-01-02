import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
  buildPlan,
  classifyFile,
  detectGitCommitOrPush,
  executePlan,
  filterDiagnostics,
  formatSummary,
  handleHookPostEdit,
  handleHookPreCommit,
  isAgentMarkdown,
  parseArgs,
  parseMakefile,
  parseUnifiedDiffLines,
  runInstallTools,
} from "../agent-check.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const cliPath = join(root, "scripts/agent-check.mjs");

function makeWorkspace(t) {
  const dir = mkdtempSync(join(tmpdir(), "agent-check-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function initGitRepo(dir) {
  const run = (args) => {
    const res = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
    assert.equal(res.status, 0, res.stderr || res.stdout);
    return res.stdout.trim();
  };
  run(["init", "-q"]);
  run(["config", "user.email", "test@example.com"]);
  run(["config", "user.name", "Test User"]);
  return run;
}

test("parseArgs parses modes, scopes, and explicit file lists", () => {
  assert.deepEqual(
    parseArgs(["--fix", "--staged", "--json"]),
    {
      mode: "fix",
      scope: "staged",
      base: null,
      files: [],
      cwd: process.cwd(),
      json: true,
      dryRun: false,
      noCache: false,
      help: false,
    },
  );
  const baseOpts = parseArgs(["--check", "--base=origin/main", "--no-cache"]);
  assert.equal(baseOpts.mode, "check");
  assert.equal(baseOpts.scope, "base");
  assert.equal(baseOpts.base, "origin/main");
  assert.equal(baseOpts.noCache, true);

  const fileOpts = parseArgs(["--plan", "--files", "a.go", "b.py"]);
  assert.equal(fileOpts.mode, "plan");
  assert.equal(fileOpts.scope, "files");
  assert.deepEqual(fileOpts.files, ["a.go", "b.py"]);
});

test("classifyFile and isAgentMarkdown protect agent-facing Markdown", () => {
  assert.deepEqual(classifyFile("cmd/server/main.go"), { kind: "go", isAgentMarkdown: false });
  assert.deepEqual(classifyFile("scripts/tool.py"), { kind: "python", isAgentMarkdown: false });
  assert.deepEqual(classifyFile("Makefile"), { kind: "make", isAgentMarkdown: false });
  assert.deepEqual(classifyFile("mk/go.mk"), { kind: "make", isAgentMarkdown: false });
  assert.deepEqual(classifyFile("README.md"), { kind: "markdown", isAgentMarkdown: false });
  assert.deepEqual(classifyFile("AGENTS.md"), { kind: "markdown", isAgentMarkdown: true });
  assert.deepEqual(classifyFile("CLAUDE.md"), { kind: "markdown", isAgentMarkdown: true });
  assert.deepEqual(classifyFile("GEMINI.md"), { kind: "markdown", isAgentMarkdown: true });
  assert.equal(isAgentMarkdown(".agents/skills/code-review/SKILL.md"), true);
  assert.equal(isAgentMarkdown("prompts/system.md"), true);
  assert.equal(isAgentMarkdown("docs/guide.md"), false);
});

test("parseMakefile extracts targets, comments, and DIFF/FIX variables", () => {
  const mk = `
.PHONY: go-fmt ci-lint
DIFF ?= false
FIX ?= false
go-fmt: ## Format Go code
\tgolangci-lint fmt ./...
ci-lint: ## Run all linters
\tgolangci-lint run ./...
%.o: %.c
\tcc -c $<
`;
  const parsed = parseMakefile(mk);
  assert.equal(parsed.hasDiffVar, true);
  assert.equal(parsed.hasFixVar, true);
  assert.equal(parsed.targets.has("go-fmt"), true);
  assert.equal(parsed.targets.get("go-fmt").description, "Format Go code");
  assert.equal(parsed.targets.has("ci-lint"), true);
  assert.equal(parsed.targets.has(".PHONY"), false);
  assert.equal(parsed.targets.has("%.o"), false);
});

test("Layer 1 prefers Makefile targets and respects DIFF in check mode plus mise wrapper", (t) => {
  const dir = makeWorkspace(t);
  writeFileSync(join(dir, "Makefile"), "DIFF ?= false\ngo-fmt:\n\techo fmt\nci-lint:\n\techo lint\n");
  writeFileSync(join(dir, ".mise.toml"), "[tools]\ngo = '1.24'\n");
  writeFileSync(join(dir, "main.go"), "package main\n");

  const deps = { commandExists: (bin) => ["make", "mise"].includes(bin) };
  const checkPlan = buildPlan(dir, ["main.go"], "check", { baseRev: "HEAD" }, deps);
  assert.equal(checkPlan.checks.length, 2);
  assert.equal(checkPlan.checks[0].cmd, "mise");
  assert.deepEqual(checkPlan.checks[0].args, ["exec", "--", "make", "go-fmt", "DIFF=true"]);
  assert.deepEqual(checkPlan.checks[1].args, ["exec", "--", "make", "ci-lint"]);

  // Without DIFF, check mode must not run a mutating `make format` target.
  writeFileSync(join(dir, "Makefile"), "format:\n\techo mutate\nlint:\n\techo lint\n");
  const noDiffPlan = buildPlan(dir, ["main.go"], "check", { baseRev: "HEAD" }, {
    commandExists: (bin) => bin === "make",
  });
  assert.equal(noDiffPlan.checks.some((c) => c.label === "make format"), false);
  assert.equal(noDiffPlan.checks.some((c) => c.label === "make lint"), true);
});

test("Layer 2 falls back to convention tools and global configs when Makefile is absent", (t) => {
  const dir = makeWorkspace(t);
  const fakeHome = makeWorkspace(t);
  writeFileSync(join(fakeHome, ".golangci.yml"), "version: '2'\n");
  mkdirSync(join(fakeHome, ".config"), { recursive: true });
  writeFileSync(join(fakeHome, ".config", "checkmake.ini"), "[minphony]\n");
  writeFileSync(join(dir, "go.mod"), "module example.com/app\ntool fillmore-labs.com/errortype\n");
  mkdirSync(join(dir, "pkg/api"), { recursive: true });
  writeFileSync(join(dir, "pkg/api/handler.go"), "package api\n");
  writeFileSync(join(dir, "script.py"), "x = 1\n");
  writeFileSync(join(dir, "uv.lock"), "");
  writeFileSync(join(dir, "Makefile.mk"), "all:\n\techo ok\n");
  writeFileSync(join(dir, "README.md"), "# Hi\n");
  writeFileSync(join(dir, "AGENTS.md"), "# Rules\n");

  const available = new Set(["golangci-lint", "go", "gohawk", "ruff", "uv", "mypy", "checkmake", "mdformat", "markdownlint"]);
  const plan = buildPlan(
    dir,
    ["pkg/api/handler.go", "script.py", "Makefile.mk", "README.md", "AGENTS.md"],
    "check",
    { baseRev: "HEAD" },
    { commandExists: (bin) => available.has(bin), homeDir: fakeHome },
  );

  const labels = plan.checks.map((c) => c.label);
  assert.ok(labels.some((l) => l.includes(`golangci-lint fmt -c ${join(fakeHome, ".golangci.yml")} --diff pkg/api/handler.go`)));
  assert.ok(labels.some((l) => l.includes("golangci-lint run") && l.includes("--new-from-rev=HEAD ./pkg/api")));
  assert.ok(labels.some((l) => l === "go tool errortype ./pkg/api"));
  assert.ok(labels.some((l) => l === "gohawk ./pkg/api"));
  assert.ok(labels.some((l) => l === "ruff format --check script.py"));
  assert.ok(labels.some((l) => l === "ruff check script.py"));
  assert.ok(plan.checks.some((c) => c.cmd === "uv" && c.args.join(" ") === "run mypy script.py"));
  assert.ok(labels.some((l) => l.includes("checkmake --config")));
  // mdformat must only run on README.md, never AGENTS.md.
  assert.ok(labels.some((l) => l === "mdformat --number --check README.md"));
  assert.equal(labels.some((l) => l.startsWith("mdformat") && l.includes("AGENTS.md")), false);
  // Missing govulncheck is reported as a gap, not an error.
  assert.deepEqual(plan.missingTools, ["govulncheck"]);
});

test("fail-fast succeeds with exit 0 when no targets and no tools exist", (t) => {
  const dir = makeWorkspace(t);
  writeFileSync(join(dir, "main.go"), "package main\n");

  const plan = buildPlan(dir, ["main.go"], "check", { baseRev: "HEAD" }, {
    commandExists: () => false,
  });
  assert.equal(plan.checks.length, 0);
  assert.deepEqual(plan.missingTools, ["golangci-lint"]);

  const summary = executePlan(plan, { mode: "check", scope: "files", noCache: true });
  assert.equal(summary.ok, true);
  assert.match(formatSummary(summary), /Missing tools \(gaps\): golangci-lint/);
});

test("detectGitCommitOrPush matches commit and push commands accurately", () => {
  assert.deepEqual(detectGitCommitOrPush("git commit -F /tmp/msg"), { action: "commit", gitCwd: null });
  assert.deepEqual(detectGitCommitOrPush("git add a.go && git commit -m 'hi'"), { action: "commit", gitCwd: null });
  assert.deepEqual(detectGitCommitOrPush("git -C sub/repo push origin HEAD"), { action: "push", gitCwd: "sub/repo" });
  assert.equal(detectGitCommitOrPush("git status --short"), null);
  assert.equal(detectGitCommitOrPush("git diff HEAD"), null);
  assert.equal(detectGitCommitOrPush("AGENT_CHECK_SKIP=1 git commit -m 'skip'"), null);
});

test("handleHookPostEdit formats single files for both Pi and Claude payloads and skips AGENTS.md", (t) => {
  const dir = makeWorkspace(t);
  writeFileSync(join(dir, "app.py"), "x=1\n");
  writeFileSync(join(dir, "AGENTS.md"), "1. a\n2. b\n");

  const calls = [];
  const deps = {
    commandExists: (b) => ["ruff", "mdformat"].includes(b),
    runCommand: (cmd, args) => {
      calls.push([cmd, ...args]);
      return { status: 0, stdout: "", stderr: "" };
    },
  };

  // Claude Code payload uses file_path
  const r1 = handleHookPostEdit(JSON.stringify({ cwd: dir, tool_input: { file_path: join(dir, "app.py") } }), deps);
  assert.equal(r1.exitCode, 0);
  assert.deepEqual(calls, [["ruff", "format", "app.py"], ["ruff", "check", "--fix", "app.py"]]);

  // Pi payload uses path; AGENTS.md must not invoke mdformat
  calls.length = 0;
  const r2 = handleHookPostEdit(JSON.stringify({ cwd: dir, tool_input: { path: "AGENTS.md" } }), deps);
  assert.equal(r2.exitCode, 0);
  assert.deepEqual(calls, []);
});

test("handleHookPreCommit blocks with exit 2 on failing staged check and caches clean staged tree", (t) => {
  const dir = makeWorkspace(t);
  const git = initGitRepo(dir);
  writeFileSync(join(dir, "go.mod"), "module example.com/test\n\ngo 1.24\n");
  writeFileSync(join(dir, "main.go"), "package main\n");
  git(["add", "go.mod", "main.go"]);
  git(["commit", "-q", "-m", "init"]);

  // Modify and stage main.go
  writeFileSync(join(dir, "main.go"), "package main\nfunc broken() {}\n");
  git(["add", "main.go"]);

  let runCount = 0;
  const failingDeps = {
    commandExists: (b) => b === "golangci-lint",
    runCommand: (cmd, args, cwd) => {
      if (cmd === "git") return spawnSync(cmd, args, { cwd, encoding: "utf8" });
      runCount += 1;
      return { status: 1, stdout: "main.go:2:1: unused func broken", stderr: "" };
    },
  };

  const blocked = handleHookPreCommit(
    JSON.stringify({ cwd: dir, tool_input: { command: "git commit -F /tmp/msg" } }),
    failingDeps,
  );
  assert.equal(blocked.exitCode, 2);
  assert.match(blocked.stderr, /agent-check blocked `git commit`/);
  assert.match(blocked.stderr, /unused func broken/);
  assert.equal(runCount, 2); // fmt + run

  // Now passing run should cache by staged tree hash so a second call does not re-run linters.
  let passRuns = 0;
  const passingDeps = {
    commandExists: (b) => b === "golangci-lint",
    runCommand: (cmd, args, cwd) => {
      if (cmd === "git") return spawnSync(cmd, args, { cwd, encoding: "utf8" });
      passRuns += 1;
      return { status: 0, stdout: "", stderr: "" };
    },
  };

  const pass1 = handleHookPreCommit(
    JSON.stringify({ cwd: dir, tool_input: { command: "git commit -F /tmp/msg" } }),
    passingDeps,
  );
  assert.equal(pass1.exitCode, 0);
  assert.equal(passRuns, 2);

  const pass2 = handleHookPreCommit(
    JSON.stringify({ cwd: dir, tool_input: { command: "git commit -F /tmp/msg" } }),
    passingDeps,
  );
  assert.equal(pass2.exitCode, 0);
  assert.equal(passRuns, 2); // served from staged-tree cache!

  // Non-commit command exits 0 immediately
  const ignored = handleHookPreCommit(
    JSON.stringify({ cwd: dir, tool_input: { command: "git status" } }),
    failingDeps,
  );
  assert.equal(ignored.exitCode, 0);
});

test("parseUnifiedDiffLines and filterDiagnostics keep only changed lines and skip MD041 on SKILL.md", () => {
  const diff = [
    "+++ b/Makefile",
    "@@ -20,0 +21,2 @@",
    "+++ b/.agents/skills/demo/SKILL.md",
    "@@ -10,1 +10,1 @@",
    "+++ b/README.md",
    "@@ -1,1 +1,1 @@",
  ].join("\n");

  const changed = parseUnifiedDiffLines(diff);
  assert.deepEqual([...changed.get("Makefile")], [21, 22]);
  assert.deepEqual([...changed.get(".agents/skills/demo/SKILL.md")], [10]);

  const checkmakeOut = [
    "Makefile:117: maxbodylength untouched pre-existing",
    "Makefile:22: minphony on changed line",
    "Error: violations found (2)",
  ].join("\n");
  const filteredMake = filterDiagnostics(checkmakeOut, changed);
  assert.equal(filteredMake.parsedCount, 2);
  assert.deepEqual(filteredMake.kept, ["Makefile:22: minphony on changed line"]);

  const mdOut = [
    ".agents/skills/demo/SKILL.md:10 error MD041/first-line-heading First line should be H1",
    ".agents/skills/demo/SKILL.md:10 error MD013/line-length Line too long",
    "README.md:1 error MD041/first-line-heading First line should be H1",
  ].join("\n");
  const filteredMd = filterDiagnostics(mdOut, changed, { skipMd041OnSkills: true });
  assert.equal(filteredMd.parsedCount, 3);
  assert.deepEqual(filteredMd.kept, [
    ".agents/skills/demo/SKILL.md:10 error MD013/line-length Line too long",
    "README.md:1 error MD041/first-line-heading First line should be H1",
  ]);

  // Unparseable crash output must yield parsedCount === 0 so executePlan fails closed.
  const crash = filterDiagnostics("fatal: invalid config syntax", changed);
  assert.equal(crash.parsedCount, 0);
});

test("runInstallTools dry-run reports installed vs missing tools", () => {
  const res = runInstallTools(true, { commandExists: (b) => b === "ruff" });
  assert.equal(res.exitCode, 0);
  assert.match(res.output, /\[OK\] ruff already installed/);
  assert.match(res.output, /\[MISSING\] golangci-lint:/);
});

test("CLI integration runs --plan and --check end-to-end in a real git repo", (t) => {
  const dir = makeWorkspace(t);
  const git = initGitRepo(dir);
  writeFileSync(join(dir, "Makefile"), "lint:\n\t@echo lint-ran\n");
  writeFileSync(join(dir, "main.go"), "package main\n");
  git(["add", "Makefile", "main.go"]);
  git(["commit", "-q", "-m", "init"]);

  // Unformatted Go file (missing blank line before comment) should be caught by Layer 2 gofmt
  // even when Layer 1 Makefile only declares `lint`.
  writeFileSync(join(dir, "main.go"), "package main\n// changed\n");
  git(["add", "main.go"]);

  const planRes = spawnSync(process.execPath, [cliPath, "--plan", "--staged", `--cwd=${dir}`], {
    encoding: "utf8",
  });
  assert.equal(planRes.status, 0, planRes.stderr);
  const plan = JSON.parse(planRes.stdout);
  assert.deepEqual(plan.files, ["main.go"]);
  assert.ok(plan.checks.some((c) => c.label === "make lint"));

  const failRes = spawnSync(
    process.execPath,
    [cliPath, "--check", "--staged", "--no-cache", `--cwd=${dir}`],
    { encoding: "utf8" },
  );
  assert.equal(failRes.status, 1, failRes.stdout);
  assert.match(failRes.stdout, /\[PASS\] \(L1\) make lint/);

  // Properly formatted Go file should pass both Layer 1 and Layer 2.
  writeFileSync(join(dir, "main.go"), "package main\n\nfunc main() {}\n");
  git(["add", "main.go"]);

  const passRes = spawnSync(
    process.execPath,
    [cliPath, "--check", "--staged", "--no-cache", `--cwd=${dir}`],
    { encoding: "utf8" },
  );
  assert.equal(passRes.status, 0, passRes.stderr || passRes.stdout);
  assert.match(passRes.stdout, /\[PASS\] \(L1\) make lint/);
});
