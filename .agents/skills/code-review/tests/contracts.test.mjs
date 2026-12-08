import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const skillPath = ".agents/skills/code-review/SKILL.md";
const protocolPath = ".agents/skills/code-review/references/REVIEW-PROTOCOL.md";
const conventionsPath = ".agents/skills/code-review/references/CONVENTIONS.md";
const feedbackPath = ".agents/skills/code-review/references/FEEDBACK.md";
const casesPath = ".agents/skills/code-review/evals/cases.json";

function read(path) {
  return readFileSync(resolve(root, path), "utf8");
}

function flat(path) {
  return read(path).replace(/\s+/g, " ");
}

function section(content, start, end) {
  const beginning = content.indexOf(start);
  assert.notEqual(beginning, -1, `missing section: ${start}`);
  const finish = content.indexOf(end, beginning + start.length);
  assert.notEqual(finish, -1, `missing section end: ${end}`);
  return content.slice(beginning, finish);
}

test("the entry point loads the protocol and preserves review gates", () => {
  const skill = flat(skillPath);
  assert.ok(skill.includes("[REVIEW-PROTOCOL.md](references/REVIEW-PROTOCOL.md)"));
  assert.match(skill, /a separate conventions reviewer whenever applicable conventions exist/);
  assert.match(skill, /even for small, low-risk changes/);
  assert.match(skill, /Every selected reviewer must finish `COMPLETE`/);
  assert.match(skill, /Never edit code, change state, or comment on a PR/);
  const protocol = flat(protocolPath);
  assert.match(protocol, /intent documents/);
  assert.match(protocol, /canonical domain sources/);
  assert.match(protocol, /domain definitions and relationships/);
  assert.match(protocol, /Domain model/);
  assert.match(protocol, /reviewer profiles/i);
  assert.match(protocol, /finding schema/);
  assert.match(protocol, /verifier subagent/);
  assert.match(protocol, /report format/i);
});

test("feedback mode takes a separate, approval-gated path", () => {
  const skill = read(skillPath);
  assert.match(skill, /^argument-hint:.*--feedback/m);
  const mode = section(skill, "**Feedback mode (`--feedback`).**", "**Standard review.**");
  assert.ok(mode.includes("[FEEDBACK.md](references/FEEDBACK.md)"));
  assert.match(mode.replace(/\s+/g, " "), /instead of running a fresh review/);
  assert.match(mode.replace(/\s+/g, " "), /For security items.*SECURITY-FEEDBACK\.md/);
  const normal = section(skill, "**Standard review.**", "## Choose the source");
  assert.match(normal.replace(/\s+/g, " "), /Never edit code, change state, or comment on a PR/);
  assert.doesNotMatch(normal, /SECURITY-FEEDBACK\.md/);
  const feedback = flat(feedbackPath);
  assert.match(feedback, /before editing code or posting a reply/);
  assert.match(feedback, /\*\*accept\*\*, \*\*push back\*\*, or \*\*can't verify\*\*/);
});

test("selection considers purpose as well as file type", () => {
  const conventions = flat(conventionsPath);
  for (const name of [
    "conventions-go", "conventions-python", "conventions-sql",
    "conventions-markdown", "conventions-mermaid",
    "conventions-acceptance-tests",
  ]) assert.ok(conventions.includes(name), `missing convention: ${name}`);
  assert.match(conventions, /file type and purpose, not extension alone/);
  assert.match(conventions, /Makefile and shell acceptance workflows/);
  assert.match(conventions, /other available conventions-\* skills/);
  assert.match(conventions, /only when their scope applies/);
  assert.match(conventions, /no applicable conventions/);
});

test("the conventions prompt supplies actual guidance and checks what was loaded", () => {
  const conventions = flat(conventionsPath);
  assert.match(conventions, /resolved absolute paths/);
  assert.match(conventions, /read each selected skill and its applicable linked references before auditing/);
  assert.match(conventions, /Do not assume the subagent inherits loaded skills/);
  assert.match(conventions, /conventions_loaded/);
  assert.match(conventions, /missing or unreadable guidance/);
  assert.match(conventions, /unknown and coverage gap/);
  assert.match(flat(skillPath), /CONVENTIONS\.md/);
});

test("documented rules and unwritten precedent have different evidence requirements", () => {
  const protocol = flat(protocolPath);
  const maintainability = section(protocol, "4. **Maintainability:**", "5. **Conventions:**");
  const conventions = section(protocol, "5. **Conventions:**", "6. **Spec and plan adherence:");
  assert.match(maintainability, /code-module-design/);
  assert.match(maintainability, /Shotgun Surgery/);
  assert.match(maintainability, /Divergent Change/);
  assert.match(maintainability, /Mysterious Name/);
  assert.match(maintainability, /demonstrated cost/);
  assert.match(maintainability, /unwritten precedent/);
  assert.match(maintainability, /at least two peer/);
  assert.match(maintainability, /documented requirements to conventions/);
  assert.match(conventions, /explicit applicable rules/);
  assert.match(conventions, /rule and code evidence/);
  assert.match(conventions, /Recommendations are not mandates/);
  assert.doesNotMatch(maintainability, /Maintainability and conventions/);
  const reliability = section(protocol, "3. **Reliability,", "4. **Maintainability:**");
  assert.match(reliability, /Hand off documented error-handling style to conventions/);

  const verification = section(protocol, "## Verify findings", "## Report format");
  assert.match(verification, /unwritten precedent/);
  assert.match(verification, /documented conventions/);
  assert.match(verification, /scope, exceptions, and precedence/);
  assert.match(verification, /explicit rules need no peer examples/);
});

test("findings and reports carry rule citations and convention coverage", () => {
  const protocol = read(protocolPath);
  const schema = JSON.parse(section(protocol, "## Finding schema and severity", "**Severity**")
    .match(/```json\n([\s\S]*?)\n```/)[1]);
  assert.ok(Array.isArray(schema.conventions_loaded));
  assert.deepEqual(Object.keys(schema.findings[0].rule).sort(),
    ["line", "requirement", "source"]);
  assert.match(flat(protocolPath), /A documented-convention finding requires `rule`/);
  assert.match(flat(protocolPath), /verified explicit convention violation/);
  assert.match(protocol, /### Conventions Coverage/);
  assert.match(protocol, /file(?:\/| or )purpose scope/);
  assert.match(flat(protocolPath), /unresolved gap/);
});

test("review-only boundaries and duplicate merging still apply", () => {
  const skill = flat(skillPath);
  const protocol = flat(protocolPath);
  assert.match(skill, /Never edit code, change state, or comment on a PR/);
  assert.match(protocol, /merge duplicates across profiles/);
  assert.match(protocol, /Keep the worktree untouched/);
  assert.match(flat(conventionsPath), /read-only/);
});

test("evaluation cases cover selection, written rules, conflicts, and missing guidance", () => {
  const cases = JSON.parse(read(casesPath));
  const required = [
    "conventions-small-go",
    "conventions-go-acceptance",
    "conventions-shell-acceptance",
    "conventions-project-exception",
    "conventions-unavailable-guidance",
  ];
  assert.equal(new Set(cases.map(item => item.id)).size, cases.length);
  for (const id of required) {
    const item = cases.find(candidate => candidate.id === id);
    assert.ok(item, `missing evaluation case: ${id}`);
    assert.ok(item.setup.length > 0);
    assert.ok(item.checks.length >= 3);
  }
  const combined = cases.filter(item => required.includes(item.id))
    .flatMap(item => item.checks).join(" ");
  assert.match(combined, /read-only conventions reviewer/);
  assert.match(combined, /explicit rule/);
  assert.match(combined, /unknown/);
});

test("new evaluation fixtures produce branch changes without touching the parent repo", () => {
  const cases = JSON.parse(read(casesPath))
    .filter(item =>
      item.id.startsWith("conventions-")
      || item.id.startsWith("spec-")
      || item.id.startsWith("module-design-"),
    );
  for (const item of cases) {
    const scratch = mkdtempSync(join(tmpdir(), "review-conventions-eval-"));
    try {
      const setup = spawnSync("bash", ["-e", "-c", item.setup.join("\n")], {
        cwd: scratch, encoding: "utf8", timeout: 30_000,
      });
      assert.equal(setup.status, 0, `${item.id}: ${setup.stderr || setup.error}`);
      const diff = spawnSync("git", ["diff", "--name-only", "main...HEAD"], {
        cwd: scratch, encoding: "utf8", timeout: 10_000,
      });
      assert.equal(diff.status, 0, `${item.id}: ${diff.stderr}`);
      assert.ok(diff.stdout.trim(), `${item.id}: fixture has no changes to review`);
      const status = spawnSync("git", ["status", "--porcelain"], {
        cwd: scratch, encoding: "utf8", timeout: 10_000,
      });
      assert.equal(status.status, 0);
      assert.equal(status.stdout, "", `${item.id}: fixture worktree is dirty`);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }
});

test("living-spec presence triggers adherence checks and acceptance guidance", () => {
  const protocol = flat(protocolPath);
  const intent = section(protocol, "## Gather review intent", "## Select and brief reviewers");
  assert.match(intent, /docs\/specs\//);
  assert.match(intent, /Gherkin living specs/);

  const adherence = section(protocol, "6. **Spec and plan adherence:", "If `--plan` was passed");
  assert.match(adherence, /repository maintains `docs\/specs\/`/);
  assert.match(adherence, /SPEC-FORMAT\.md/);
  assert.match(adherence, /conventions-acceptance-tests/);
  assert.match(adherence, /Missing living-spec updates/);
  assert.match(adherence, /system-boundary behaviour/);
  assert.match(adherence, /internal unit-only behaviour out of scope/);

  const report = section(protocol, "## Report format", "````markdown");
  assert.match(report, /missing living-spec updates/);

  const conventions = flat(conventionsPath);
  assert.match(conventions, /Living specs \(`docs\/specs\/`\).*conventions-acceptance-tests/);

  const cases = JSON.parse(read(casesPath));
  const specCase = cases.find(item => item.id === "spec-missing-living-feature");
  assert.ok(specCase, "missing evaluation case: spec-missing-living-feature");
  assert.ok(specCase.setup.length > 0);
  assert.ok(specCase.checks.length >= 3);
});

test("new guidance links resolve", () => {
  const securityFeedbackPath = join(dirname(feedbackPath), "SECURITY-FEEDBACK.md");
  for (const path of [skillPath, protocolPath, conventionsPath, feedbackPath, securityFeedbackPath]) {
    const content = read(path);
    for (const match of content.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)) {
      if (match[1].includes("://")) continue;
      assert.ok(existsSync(resolve(dirname(resolve(root, path)), match[1])),
        `${path}: broken link ${match[1]}`);
    }
  }
});

test("security feedback real-impact gate covers availability, integrity, and auth bypasses", () => {
  const securityFeedback = flat(".agents/skills/code-review/references/SECURITY-FEEDBACK.md");
  assert.match(securityFeedback, /authorization bypass/);
  assert.match(securityFeedback, /integrity loss/);
  assert.match(securityFeedback, /availability loss/);
  assert.match(securityFeedback, /crash recoverability.*severity factor/i);
  assert.doesNotMatch(securityFeedback, /Fail if it is only a robustness issue, such as a restartable crash/);
});

test("adversarial safety reviewer runs is-it-safe without nested subagents", () => {
  const skill = flat(skillPath);
  const protocol = flat(protocolPath);
  const isItSafe = read(".agents/skills/is-it-safe/SKILL.md");
  const investigation = flat(".agents/skills/is-it-safe/references/INVESTIGATION.md");

  assert.doesNotMatch(isItSafe, /^disable-model-invocation:/m);
  assert.match(isItSafe.replace(/\s+/g, " "), /no nested subagents/);
  assert.match(investigation, /never spawn a nested subagent/);
  assert.match(skill, /adversarial safety reviewer to read and follow \[is-it-safe\]\(\.\.\/is-it-safe\/SKILL\.md\)/);
  assert.match(protocol, /Skip it for pure documentation, comment-only, formatting-only/);
  assert.match(protocol, /Prefer a different frontier model on the same provider/);
  assert.match(protocol, /without spawning nested subagents/);
  assert.match(protocol, /### Adversarial Safety/);
});

test("newcomer spec reviewer runs blank-slate on Gherkin diffs and hands off fixes to spec-rewrite", () => {
  const skill = flat(skillPath);
  const protocol = flat(protocolPath);
  const conventions = flat(conventionsPath);
  const specFormat = flat(".agents/skills/shared/SPEC-FORMAT.md");
  const specRewrite = read(".agents/skills/spec-rewrite/SKILL.md");

  assert.match(specFormat, /## Newcomer check/);
  assert.doesNotMatch(specRewrite, /^disable-model-invocation:/m);
  assert.match(skill, /separate read-only blank-slate newcomer spec reviewer/);
  assert.match(skill, /read and follow \[spec-rewrite\]\(\.\.\/spec-rewrite\/SKILL\.md\)/);
  assert.match(protocol, /newcomer spec reviewer.*blank-slate briefing/);
  assert.match(protocol, /Withhold.*DIFF_PATH.*CONTEXT_PATH/);
  assert.match(protocol, /8\. \*\*Newcomer spec clarity:\*\*/);
  assert.match(protocol, /SPEC-FORMAT\.md#newcomer-check/);
  assert.match(protocol, /\[spec-rewrite\]\(\.\.\/\.\.\/spec-rewrite\/SKILL\.md\)/);
  assert.match(conventions, /SPEC-FORMAT\.md.*voice-product/);

  const cases = JSON.parse(read(casesPath));
  const clarityCase = cases.find(item => item.id === "spec-newcomer-clarity");
  assert.ok(clarityCase, "missing evaluation case: spec-newcomer-clarity");
  assert.ok(clarityCase.setup.length > 0);
  assert.ok(clarityCase.checks.length >= 3);
});

test("module-design reviewer runs code-module-design with explicit loading and cost verification", () => {
  const skill = flat(skillPath);
  const protocol = flat(protocolPath);
  const moduleDesignSkill = read(".agents/skills/code-module-design/SKILL.md");

  assert.doesNotMatch(moduleDesignSkill, /^disable-model-invocation:/m);
  assert.match(skill, /separate read-only module-design reviewer to read and follow \[code-module-design\]\(\.\.\/code-module-design\/SKILL\.md\)/);
  assert.match(protocol, /Start a separate read-only \*\*module-design reviewer\*\*/);
  assert.match(protocol, /resolved absolute paths to \[code-module-design\]\(\.\.\/\.\.\/code-module-design\/SKILL\.md\) and its \[REVIEW\.md\]\(\.\.\/\.\.\/code-module-design\/references\/REVIEW\.md\)/);
  assert.match(protocol, /record them in `conventions_loaded`/);
  assert.match(protocol, /skip Mermaid diagrams/);

  const maintainability = section(protocol, "4. **Maintainability:**", "5. **Conventions:**");
  assert.match(maintainability, /Hand off module depth, seams, pass-through wrappers, and placement.*to module design/);

  const moduleDesign = section(protocol, "9. **Module design (`code-module-design`):**", "## Finding schema and severity");
  assert.match(moduleDesign, /Shallow clusters and caller coordination/);
  assert.match(moduleDesign, /Pass-through wrappers \(Deletion test\)/);
  assert.match(moduleDesign, /Misplaced ownership and leakage/);
  assert.match(moduleDesign, /Hypothetical seams and dependency direction/);
  assert.match(moduleDesign, /Implicit pipeline contracts/);
  assert.match(moduleDesign, /Test surface and constructability/);
  assert.match(moduleDesign, /concrete demonstrated cost/);

  const verification = section(protocol, "## Verify findings", "## Report format");
  assert.match(verification, /For module-design \(`code-module-design`\) findings/);
  assert.match(verification, /deletion test/);
  assert.match(verification, /Refute claims based solely on pattern preference/);

  const cases = JSON.parse(read(casesPath));
  for (const id of [
    "module-design-shallow-passthrough-and-seam",
    "module-design-justified-seam",
  ]) {
    const item = cases.find(candidate => candidate.id === id);
    assert.ok(item, `missing evaluation case: ${id}`);
    assert.ok(item.setup.length > 0);
    assert.ok(item.checks.length >= 3);
  }
});
