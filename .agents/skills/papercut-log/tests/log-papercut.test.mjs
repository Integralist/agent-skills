import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { addPapercut, listPapercuts, parseArgs, prunePapercuts } from "../scripts/log-papercut.mjs";

function tempLog(t) {
  const dir = mkdtempSync(join(tmpdir(), "papercut-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, "papercuts.jsonl");
}

test("addPapercut appends normalized JSONL and listPapercuts groups by count", (t) => {
  const logPath = tempLog(t);
  addPapercut(
    { skill: "pr-monitor", kind: "tool-bug", tried: "gh pr checks", expected: "exit 0", actual: "exit 1 on no checks", fix: "allow no checks" },
    { logPath, now: () => "2026-11-30T15:00:00Z", cwd: "/tmp/demo" },
  );
  addPapercut(
    { skill: "pr-monitor", kind: "stale-doc", tried: "watch", expected: "fast exit", actual: "slept 2m", fix: "short-circuit" },
    { logPath, now: () => "2026-11-30T15:01:00Z", cwd: "/tmp/demo" },
  );
  addPapercut(
    { skill: "commit", kind: "skill-gap", tried: "git commit", expected: "clean", actual: "hook failed", fix: "check hook" },
    { logPath, now: () => "2026-11-30T15:02:00Z", cwd: "/tmp/demo" },
  );

  const summary = listPapercuts({ logPath });
  assert.equal(summary.total, 3);
  assert.equal(summary.groups[0].skill, "pr-monitor");
  assert.equal(summary.groups[0].count, 2);
  assert.equal(summary.groups[1].skill, "commit");
  assert.equal(summary.groups[1].count, 1);
});

test("rejects invalid kind, missing required fields, and unknown flags", (t) => {
  const logPath = tempLog(t);
  assert.throws(() => parseArgs(["add", "--bogus=1"]), /Invalid or unknown flag/);
  assert.throws(() => addPapercut({ skill: "x", kind: "nope", tried: "a", actual: "b" }, { logPath }), /Invalid --kind/);
  assert.throws(() => addPapercut({ skill: "x", kind: "tool-bug", tried: "a" }, { logPath }), /required/);
});

test("prunePapercuts removes matching skill entries and skips malformed JSONL lines", (t) => {
  const logPath = tempLog(t);
  writeFileSync(logPath, "not-json\n", "utf8");
  addPapercut({ skill: "pr-monitor", kind: "tool-bug", tried: "a", actual: "b" }, { logPath });
  addPapercut({ skill: "eval", kind: "skill-gap", tried: "c", actual: "d" }, { logPath });

  const pruned = prunePapercuts({ skill: "pr-monitor", logPath });
  assert.deepEqual(pruned, { removed: 1, remaining: 1 });
  const left = listPapercuts({ logPath });
  assert.equal(left.total, 1);
  assert.equal(left.groups[0].skill, "eval");
  assert.throws(() => prunePapercuts({ logPath }), /Specify --skill/);
});
