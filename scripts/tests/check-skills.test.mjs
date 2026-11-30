import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { lintRepo, lintSkill, stripFencedCode } from "../check-skills.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function makeSkill(t, name, skillContent, refs = {}) {
  const root = mkdtempSync(join(tmpdir(), "check-skills-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, ".agents/skills", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "SKILL.md"), skillContent);
  for (const [rel, content] of Object.entries(refs)) {
    const target = join(dir, "references", rel);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  return { root, dir };
}

const VALID_SKILL = `---
name: demo-skill
description: >-
  Check demo files. Use when the user asks to inspect demo files.
argument-hint: "[--strict] [steering]"
allowed-tools: Bash(git merge-base:*), Bash(git status:*)
metadata:
  model-tier: moderate
---

Inspect files cleanly. See [guide](references/GUIDE.md).

1. Run with \`--strict\` when requested.
2. Report the result.
`;

test("valid skill passes all checks", (t) => {
  const { root, dir } = makeSkill(t, "demo-skill", VALID_SKILL, {
    "GUIDE.md": "1. First step.\n2. Second step.\n",
  });
  assert.deepEqual(lintSkill(dir, root), []);
});

test("rejects name mismatch, missing model-tier, and missing discovery trigger", (t) => {
  const { root, dir } = makeSkill(
    t,
    "demo-skill",
    `---
name: wrong-name
description: Does vague things.
---

Body text.
`,
  );
  const errors = lintSkill(dir, root);
  assert.ok(errors.some((e) => e.includes("does not match directory")), errors.join("\n"));
  assert.ok(errors.some((e) => e.includes("explicit trigger phrase")), errors.join("\n"));
  assert.ok(errors.some((e) => e.includes("metadata.model-tier")), errors.join("\n"));
});

test("allows concise descriptions when disable-model-invocation is true", (t) => {
  const { root, dir } = makeSkill(
    t,
    "demo-skill",
    `---
name: demo-skill
description: Run a manual diagnostic.
disable-model-invocation: true
metadata:
  model-tier: trivial
---

Run it.
`,
  );
  assert.deepEqual(lintSkill(dir, root), []);
});

test("flags unsafe allowed-tools wildcards and mutating commands while allowing merge-base", (t) => {
  const { root, dir } = makeSkill(
    t,
    "demo-skill",
    `---
name: demo-skill
description: Run checks. Use when checking git state.
allowed-tools: Bash(git branch:*), Bash(git merge:*), Bash(gh pr create:*)
metadata:
  model-tier: trivial
---

Body.
`,
  );
  const errors = lintSkill(dir, root);
  assert.ok(errors.some((e) => e.includes("dual-purpose git wildcard")), errors.join("\n"));
  assert.ok(errors.some((e) => e.includes("mutating git command")), errors.join("\n"));
  assert.ok(errors.some((e) => e.includes("mutating gh pr command")), errors.join("\n"));
});

test("flags broken links, orphan references, undocumented flags, repeated 1. lists, and >500-line bodies", (t) => {
  const longBody = Array.from({ length: 505 }, (_, i) => `line ${i}`).join("\n");
  const { root, dir } = makeSkill(
    t,
    "demo-skill",
    `---
name: demo-skill
description: Check files. Use when auditing.
argument-hint: "[--missing-flag]"
metadata:
  model-tier: moderate
---

See [missing](references/NOPE.md).

1. First
1. Second

${longBody}
`,
    { "ORPHAN.md": "Unused reference.\n" },
  );
  const errors = lintSkill(dir, root);
  assert.ok(errors.some((e) => e.includes("broken relative link -> references/NOPE.md")), errors.join("\n"));
  assert.ok(errors.some((e) => e.includes("unreferenced file in references/")), errors.join("\n"));
  assert.ok(errors.some((e) => e.includes('argument-hint flag "--missing-flag"')), errors.join("\n"));
  assert.ok(errors.some((e) => e.includes('repeated "1." ordered-list marker')), errors.join("\n"));
  assert.ok(errors.some((e) => e.includes("max 500")), errors.join("\n"));
});

test("ignores links inside nested 4-backtick fences and inline code", (t) => {
  const fenced = "````markdown\n[example](./spec.md)\n```\ncode\n```\n````\nOutside `[inline](./nope.md)`.\n";
  assert.equal(stripFencedCode(fenced).includes("./spec.md"), false);
  const { root, dir } = makeSkill(
    t,
    "demo-skill",
    `---
name: demo-skill
description: Template demo. Use when testing fences.
metadata:
  model-tier: trivial
---

${fenced}`,
  );
  assert.deepEqual(lintSkill(dir, root), []);
});

test("live repository passes skill linting", () => {
  const { checked, errors } = lintRepo(repoRoot);
  assert.ok(checked >= 80, `expected at least 80 skills, checked ${checked}`);
  assert.deepEqual(errors, []);
});
