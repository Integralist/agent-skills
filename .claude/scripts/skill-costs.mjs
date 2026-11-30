#!/usr/bin/env node
// Extract per-skill invocation counts and attributed cost deltas from Claude
// Code session JSONL transcripts, and report skill spend + unused auto-skills.
// Zero external dependencies; stores metadata only (no prompts or file text).
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

export const DEFAULT_PRICING = {
  input: 5.0,
  output: 25.0,
  cacheRead: 0.5,
  cacheCreation: 6.25,
};

const BUILTIN_COMMANDS = new Set([
  "add-dir", "bug", "clear", "compact", "config", "context", "copy", "cost",
  "doctor", "exit", "export", "help", "ide", "init", "install-github-app",
  "login", "logout", "mcp", "memory", "model", "permissions", "plan", "pr-comments",
  "quit", "release-notes", "resume", "review", "rewind", "status", "statusline",
  "terminal-setup", "upgrade", "usage", "vim",
]);

export function defaultSkillLogPath() {
  return process.env.CLAUDE_SKILL_COST_LOG || join(homedir(), ".claude", "skill-costs.jsonl");
}

export function defaultSkillsDir() {
  return join(homedir(), ".agents", "skills");
}

export function computeUsageCost(usage, pricing = DEFAULT_PRICING) {
  const input = usage?.input_tokens || 0;
  const output = usage?.output_tokens || 0;
  const cacheRead = usage?.cache_read_input_tokens || 0;
  const cacheCreation = usage?.cache_creation_input_tokens || 0;
  const cost =
    (input * pricing.input +
      output * pricing.output +
      cacheRead * pricing.cacheRead +
      cacheCreation * pricing.cacheCreation) /
    1_000_000;
  return { input, output, cacheRead, cacheCreation, cost };
}

function extractTextBlocks(content) {
  if (typeof content === "string") return [content];
  if (!Array.isArray(content)) return [];
  return content.filter((b) => b?.type === "text" && typeof b.text === "string").map((b) => b.text);
}

function isHumanPromptEntry(obj) {
  if (obj?.type !== "user" && obj?.message?.role !== "user") return false;
  const content = obj?.message?.content;
  if (typeof content === "string") return content.trim().length > 0;
  if (!Array.isArray(content)) return false;
  const hasToolResult = content.some((b) => b?.type === "tool_result");
  const hasText = content.some((b) => b?.type === "text" && b.text?.trim());
  return hasText && !hasToolResult;
}

function parseSkillCommand(obj, knownSkills) {
  for (const text of extractTextBlocks(obj?.message?.content)) {
    const match = text.match(/<command-name>\/?([^<\s]+)<\/command-name>/);
    if (!match) continue;
    const raw = match[1].trim();
    const name = raw.includes(":") ? raw.split(":").pop() : raw;
    if (BUILTIN_COMMANDS.has(name)) continue;
    if (knownSkills && knownSkills.size > 0 && !knownSkills.has(name)) continue;
    return name;
  }
  return null;
}

function extractAssistantSkillTriggers(obj) {
  const content = obj?.message?.content;
  if (!Array.isArray(content)) return [];
  const triggers = [];
  for (const item of content) {
    if (item?.type !== "tool_use") continue;
    if (item.name === "Skill" && item.input?.skill) {
      const raw = String(item.input.skill).trim();
      const name = raw.includes(":") ? raw.split(":").pop() : raw;
      if (name) triggers.push({ skill: name, trigger: "model" });
    } else if (item.name === "Read" && typeof item.input?.file_path === "string") {
      const m = item.input.file_path.match(/(?:^|\/)skills\/([^/]+)\/SKILL\.md$/);
      if (m) triggers.push({ skill: m[1], trigger: "read" });
    }
  }
  return triggers;
}

export function listKnownSkills(skillsDir = defaultSkillsDir()) {
  const all = new Set();
  const modelInvocable = [];
  if (!skillsDir || !existsSync(skillsDir)) return { all, modelInvocable };
  for (const entry of readdirSync(skillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "shared") continue;
    const skillFile = join(skillsDir, entry.name, "SKILL.md");
    if (!existsSync(skillFile)) continue;
    all.add(entry.name);
    const text = readFileSync(skillFile, "utf8");
    const fm = text.match(/^---\n([\s\S]*?)\n---/)?.[1] || "";
    if (!/^disable-model-invocation:\s*true\s*$/m.test(fm)) {
      modelInvocable.push(entry.name);
    }
  }
  modelInvocable.sort();
  return { all, modelInvocable };
}

// Walk transcript events, deduplicate streaming usage by message.id, and
// attribute turn costs from each skill trigger until the next human prompt
// or next skill invocation.
export function analyzeTranscript(jsonlText, { sessionId = "unknown", knownSkills = null, pricing = DEFAULT_PRICING, now = () => new Date().toISOString() } = {}) {
  const rawEntries = [];
  for (const line of jsonlText.split("\n")) {
    if (!line.trim()) continue;
    try {
      rawEntries.push(JSON.parse(line));
    } catch {
      // Skip malformed lines.
    }
  }

  // Keep final usage snapshot for each deduplicated message.id.
  const usageByMessageId = new Map();
  for (const obj of rawEntries) {
    if (obj?.message?.id && obj?.message?.usage) {
      usageByMessageId.set(obj.message.id, obj.message.usage);
    }
  }

  const invocations = [];
  let active = null;
  const countedMessageIds = new Set();

  const startInvocation = (skill, trigger, ts) => {
    if (active && active.skill === skill && trigger === "read" && active.turns <= 1) {
      return;
    }
    if (active) invocations.push(active);
    active = {
      ts: ts || now(),
      session: sessionId,
      skill,
      trigger,
      turns: 0,
      cost: 0,
      input: 0,
      output: 0,
      cache_read: 0,
      cache_creation: 0,
    };
  };

  for (const obj of rawEntries) {
    const ts = obj?.timestamp || null;
    if (isHumanPromptEntry(obj)) {
      const cmdSkill = parseSkillCommand(obj, knownSkills);
      if (cmdSkill) {
        startInvocation(cmdSkill, "user", ts);
      } else if (active) {
        invocations.push(active);
        active = null;
      }
      continue;
    }

    for (const trig of extractAssistantSkillTriggers(obj)) {
      startInvocation(trig.skill, trig.trigger, ts);
    }

    const msgId = obj?.message?.id;
    if (active && msgId && usageByMessageId.has(msgId) && !countedMessageIds.has(msgId)) {
      countedMessageIds.add(msgId);
      const u = computeUsageCost(usageByMessageId.get(msgId), pricing);
      active.turns += 1;
      active.cost = Number((active.cost + u.cost).toFixed(6));
      active.input += u.input;
      active.output += u.output;
      active.cache_read += u.cacheRead;
      active.cache_creation += u.cacheCreation;
    }
  }

  if (active) invocations.push(active);
  return invocations;
}

export function appendSkillRecords(records, outPath = defaultSkillLogPath()) {
  if (!records.length) return 0;
  mkdirSync(dirname(outPath), { recursive: true });
  const payload = records.map((r) => JSON.stringify(r)).join("\n") + "\n";
  appendFileSync(outPath, payload, "utf8");
  return records.length;
}

export function buildReport({ logPath = defaultSkillLogPath(), skillsDir = defaultSkillsDir(), days = null, nowMs = Date.now() } = {}) {
  const cutoffMs = days != null ? nowMs - days * 86_400_000 : null;
  const bySkill = new Map();

  if (existsSync(logPath)) {
    for (const line of readFileSync(logPath, "utf8").split("\n")) {
      if (!line.trim()) continue;
      let rec;
      try {
        rec = JSON.parse(line);
      } catch {
        continue;
      }
      if (cutoffMs != null) {
        const tsMs = Date.parse(rec.ts || "");
        if (!Number.isFinite(tsMs) || tsMs < cutoffMs) continue;
      }
      const cur = bySkill.get(rec.skill) || {
        skill: rec.skill,
        calls: 0,
        user: 0,
        model: 0,
        read: 0,
        totalCost: 0,
        totalTurns: 0,
      };
      cur.calls += 1;
      if (rec.trigger === "user" || rec.trigger === "model" || rec.trigger === "read") {
        cur[rec.trigger] += 1;
      }
      cur.totalCost += Number(rec.cost || 0);
      cur.totalTurns += Number(rec.turns || 0);
      bySkill.set(rec.skill, cur);
    }
  }

  const rows = [...bySkill.values()]
    .map((r) => ({
      ...r,
      totalCost: Number(r.totalCost.toFixed(4)),
      avgCost: Number((r.totalCost / r.calls).toFixed(4)),
      avgTurns: Number((r.totalTurns / r.calls).toFixed(1)),
    }))
    .sort((a, b) => b.totalCost - a.totalCost || b.calls - a.calls || a.skill.localeCompare(b.skill));

  const { modelInvocable } = listKnownSkills(skillsDir);
  const unusedModelInvocable = modelInvocable.filter((name) => !bySkill.has(name));
  return { rows, unusedModelInvocable };
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const positional = [];
  const opts = {};
  for (const arg of rest) {
    const m = arg.match(/^--([a-z-]+)=(.+)$/);
    if (m) opts[m[1]] = m[2];
    else positional.push(arg);
  }
  return { command, positional, opts };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { command, positional, opts } = parseArgs(process.argv.slice(2));
  if (command === "log") {
    const transcriptPath = positional[0];
    if (!transcriptPath || !existsSync(transcriptPath)) process.exit(0);
    const { all } = listKnownSkills(opts["skills-dir"] || defaultSkillsDir());
    const records = analyzeTranscript(readFileSync(transcriptPath, "utf8"), {
      sessionId: opts.session || "unknown",
      knownSkills: all,
    });
    appendSkillRecords(records, opts.out || defaultSkillLogPath());
  } else if (command === "report") {
    const days = opts.days != null ? Number(opts.days) : null;
    const report = buildReport({
      logPath: opts.log || defaultSkillLogPath(),
      skillsDir: opts["skills-dir"] || defaultSkillsDir(),
      days: Number.isFinite(days) ? days : null,
    });
    if (report.rows.length === 0) {
      console.log("No skill invocations logged yet.");
    } else {
      console.log("Skill | Calls (u/m/r) | Total Cost | Avg Cost | Avg Turns");
      console.log("--- | --- | --- | --- | ---");
      for (const r of report.rows) {
        console.log(`${r.skill} | ${r.calls} (${r.user}/${r.model}/${r.read}) | $${r.totalCost.toFixed(4)} | $${r.avgCost.toFixed(4)} | ${r.avgTurns}`);
      }
    }
    if (report.unusedModelInvocable.length > 0) {
      console.log(`\nUnused model-invocable skills (${report.unusedModelInvocable.length}): ${report.unusedModelInvocable.join(", ")}`);
    }
  } else {
    console.error("Usage: skill-costs.mjs <log <transcript.jsonl> [--session=<id>] [--out=<path>] | report [--log=<path>] [--days=<n>]>");
    process.exit(2);
  }
}
