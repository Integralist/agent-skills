import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { analyzeTranscript, appendSkillRecords, buildReport } from "../skill-costs.mjs";

function toJsonl(entries) {
  return entries.map((e) => JSON.stringify(e)).join("\n") + "\n";
}

test("analyzeTranscript deduplicates message usage, attributes per-skill cost deltas, and avoids double-counting Read", () => {
  const transcript = toJsonl([
    {
      type: "user",
      timestamp: "2026-11-30T10:00:00Z",
      message: { role: "user", content: "<command-name>/copy</command-name>" },
    },
    {
      type: "user",
      timestamp: "2026-11-30T10:01:00Z",
      message: { role: "user", content: "<command-name>/summarize</command-name> https://example.com" },
    },
    {
      type: "assistant",
      timestamp: "2026-11-30T10:01:02Z",
      message: {
        id: "msg-1",
        role: "assistant",
        content: [{ type: "tool_use", name: "Read", input: { file_path: "/Users/me/.agents/skills/summarize/SKILL.md" } }],
        usage: { input_tokens: 100, output_tokens: 50 },
      },
    },
    {
      type: "assistant",
      timestamp: "2026-11-30T10:01:05Z",
      message: {
        id: "msg-1",
        role: "assistant",
        content: [{ type: "text", text: "Summary" }],
        usage: { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 10000 },
      },
    },
    {
      type: "user",
      timestamp: "2026-11-30T10:02:00Z",
      message: { role: "user", content: "Now review the diff" },
    },
    {
      type: "assistant",
      timestamp: "2026-11-30T10:02:02Z",
      message: {
        id: "msg-2",
        role: "assistant",
        content: [{ type: "tool_use", name: "Skill", input: { skill: "code-review" } }],
        usage: { input_tokens: 2000, output_tokens: 400 },
      },
    },
    {
      type: "user",
      timestamp: "2026-11-30T10:02:03Z",
      message: { role: "user", content: [{ type: "tool_result", tool_use_id: "1", content: "ok" }] },
    },
    {
      type: "assistant",
      timestamp: "2026-11-30T10:02:10Z",
      message: {
        id: "msg-3",
        role: "assistant",
        content: [{ type: "text", text: "Looks good" }],
        usage: { input_tokens: 2000, output_tokens: 600 },
      },
    },
  ]);

  const records = analyzeTranscript(transcript, {
    sessionId: "sess-1",
    knownSkills: new Set(["summarize", "code-review"]),
  });
  assert.equal(records.length, 2);
  assert.equal(records[0].skill, "summarize");
  assert.equal(records[0].trigger, "user");
  assert.equal(records[0].turns, 1);
  assert.equal(records[0].cost, 0.015);
  assert.equal(records[1].skill, "code-review");
  assert.equal(records[1].trigger, "model");
  assert.equal(records[1].turns, 2);
  assert.equal(records[1].cost, 0.045);
});

test("buildReport ranks skills by cost and flags unused model-invocable skills", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "skill-costs-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const logPath = join(dir, "skill-costs.jsonl");
  const skillsDir = join(dir, "skills");
  for (const [name, disabled] of [["used-skill", false], ["idle-skill", false], ["manual-skill", true]]) {
    mkdirSync(join(skillsDir, name), { recursive: true });
    writeFileSync(
      join(skillsDir, name, "SKILL.md"),
      `---\nname: ${name}\ndescription: Use when testing.\n${disabled ? "disable-model-invocation: true\n" : ""}metadata:\n  model-tier: trivial\n---\nBody\n`,
    );
  }

  appendSkillRecords(
    [
      { ts: "2026-11-30T10:00:00Z", session: "s1", skill: "used-skill", trigger: "model", turns: 3, cost: 0.12 },
      { ts: "2026-11-30T11:00:00Z", session: "s2", skill: "used-skill", trigger: "user", turns: 1, cost: 0.04 },
    ],
    logPath,
  );

  const report = buildReport({ logPath, skillsDir, nowMs: Date.parse("2026-11-30T12:00:00Z") });
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0].skill, "used-skill");
  assert.equal(report.rows[0].calls, 2);
  assert.equal(report.rows[0].totalCost, 0.16);
  assert.deepEqual(report.unusedModelInvocable, ["idle-skill"]);
});
