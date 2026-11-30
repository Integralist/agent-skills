#!/usr/bin/env node
// Append-only local friction ("papercut") logger. Zero external dependencies.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const VALID_KINDS = new Set(["tool-bug", "skill-gap", "stale-doc", "silent-error"]);
const ALLOWED_FLAGS = new Set(["skill", "kind", "tried", "expected", "actual", "fix", "repo", "file", "all"]);

export function defaultLogPath() {
  return process.env.PAPERCUT_LOG || join(homedir(), ".agents", "papercuts.jsonl");
}

export function parseArgs(argv) {
  const [command, ...rest] = argv;
  const opts = {};
  for (const arg of rest) {
    if (arg === "--all") {
      opts.all = true;
      continue;
    }
    const m = arg.match(/^--([a-z-]+)=(.*)$/s);
    if (!m || !ALLOWED_FLAGS.has(m[1])) {
      throw new Error(`Invalid or unknown flag: ${arg} (use --key=value)`);
    }
    opts[m[1]] = m[2];
  }
  return { command, opts };
}

function cleanText(value, maxLen = 280) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

export function addPapercut(opts, { logPath = defaultLogPath(), now = () => new Date().toISOString(), cwd = process.cwd() } = {}) {
  const skill = cleanText(opts.skill || "general", 80);
  const kind = cleanText(opts.kind || "tool-bug", 40);
  if (!VALID_KINDS.has(kind)) {
    throw new Error(`Invalid --kind "${kind}" (expected: ${[...VALID_KINDS].join(", ")})`);
  }
  const tried = cleanText(opts.tried);
  const expected = cleanText(opts.expected);
  const actual = cleanText(opts.actual);
  const fix = cleanText(opts.fix);
  if (!tried || !actual) {
    throw new Error("Both --tried and --actual are required");
  }

  const entry = {
    ts: now(),
    skill,
    repo: cleanText(opts.repo || basename(cwd), 80),
    kind,
    tried,
    expected,
    actual,
    fix,
  };
  mkdirSync(dirname(logPath), { recursive: true });
  appendFileSync(logPath, JSON.stringify(entry) + "\n", "utf8");
  return entry;
}

export function readPapercuts(logPath = defaultLogPath()) {
  if (!existsSync(logPath)) return [];
  const lines = readFileSync(logPath, "utf8").split("\n").filter((l) => l.trim());
  const entries = [];
  for (const line of lines) {
    try {
      entries.push(JSON.parse(line));
    } catch {
      // Skip malformed lines rather than crashing triage.
    }
  }
  return entries;
}

export function listPapercuts({ skill = null, logPath = defaultLogPath() } = {}) {
  const entries = readPapercuts(logPath).filter((e) => !skill || e.skill === skill);
  const grouped = new Map();
  for (const entry of entries) {
    const key = entry.skill || "general";
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(entry);
  }
  const groups = [...grouped.entries()]
    .map(([name, items]) => ({ skill: name, count: items.length, items }))
    .sort((a, b) => b.count - a.count || a.skill.localeCompare(b.skill));
  return { total: entries.length, groups };
}

export function prunePapercuts({ skill = null, all = false, logPath = defaultLogPath() } = {}) {
  if (!all && !skill) {
    throw new Error("Specify --skill=<name> or --all to prune");
  }
  const existing = readPapercuts(logPath);
  const kept = all ? [] : existing.filter((e) => e.skill !== skill);
  const removed = existing.length - kept.length;
  if (existsSync(logPath)) {
    writeFileSync(logPath, kept.map((e) => JSON.stringify(e)).join("\n") + (kept.length ? "\n" : ""), "utf8");
  }
  return { removed, remaining: kept.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { command, opts } = parseArgs(process.argv.slice(2));
    const logPath = opts.file || defaultLogPath();
    if (command === "add") {
      const entry = addPapercut(opts, { logPath });
      console.log(`Logged papercut: ${entry.skill} (${entry.kind}) — ${entry.actual}`);
    } else if (command === "list") {
      console.log(JSON.stringify(listPapercuts({ skill: opts.skill || null, logPath }), null, 2));
    } else if (command === "prune") {
      const res = prunePapercuts({ skill: opts.skill || null, all: Boolean(opts.all), logPath });
      console.log(JSON.stringify(res));
    } else {
      console.error("Usage: log-papercut.mjs <add|list|prune> [--skill=<name>] [--kind=...] [--tried=...] [--expected=...] [--actual=...] [--fix=...] [--all]");
      process.exit(2);
    }
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
