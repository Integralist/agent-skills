#!/usr/bin/env node
// Lint skills in .agents/skills and .pi/agent/skills against SKILL-MECHANICS
// and repo invariants. Zero external dependencies.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const VALID_TIERS = new Set(["trivial", "moderate", "complex", "frontier"]);
const MAX_BODY_LINES = 500;
const TRIGGER_RE =
  /\b(use when|use only when|use for|mandatory|load this before|apply\b[^.]*\bwhenever|trigger)/i;

const UNSAFE_ALLOWED_TOOLS = [
  { re: /Bash\(git\s+(?:branch|symbolic-ref|config|worktree):\*\)/, label: "broad dual-purpose git wildcard" },
  { re: /Bash\(gh\s+pr:\*\)/, label: "broad dual-purpose gh pr wildcard" },
  {
    re: /Bash\(git\s+(?:commit|push|reset|checkout|rebase|merge|clean|rm)(?=[\s:)])/,
    label: "mutating git command",
  },
  {
    re: /Bash\(gh\s+pr\s+(?:create|edit|merge|close|comment|review)(?=[\s:)])/,
    label: "mutating gh pr command",
  },
  { re: /Bash\(rm(?=[\s:)])/, label: "destructive rm command" },
];

export function parseFrontmatter(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!match) return null;
  const raw = match[1];
  const body = text.slice(match[0].length);
  const lines = raw.split("\n");

  function scalar(key) {
    const m = raw.match(new RegExp(`^${key}:\\s*(.+)$`, "m"));
    if (!m) return null;
    return m[1].trim().replace(/^["']|["']$/g, "");
  }

  function folded(key) {
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(new RegExp(`^${key}:\\s*(.*)$`));
      if (!m) continue;
      const val = m[1].trim();
      if (val === ">-" || val === ">" || val === "|-" || val === "|") {
        const parts = [];
        for (let j = i + 1; j < lines.length; j++) {
          if (/^[ \t]+/.test(lines[j]) || lines[j].trim() === "") {
            parts.push(lines[j].trim());
          } else {
            break;
          }
        }
        return parts.join(" ").trim();
      }
      return val.replace(/^["']|["']$/g, "");
    }
    return "";
  }

  const tierMatch = raw.match(/^\s+model-tier:\s*(\S+)/m);
  return {
    raw,
    body,
    name: scalar("name"),
    description: folded("description"),
    disableModelInvocation: /^disable-model-invocation:\s*true\s*$/m.test(raw),
    argumentHint: scalar("argument-hint"),
    allowedTools: scalar("allowed-tools"),
    modelTier: tierMatch ? tierMatch[1].replace(/^["']|["']$/g, "") : null,
  };
}

// Blank out fenced code blocks while preserving line numbers; handles nested
// fences (for example, 4-backtick wrappers around 3-backtick blocks).
export function stripFencedCode(text) {
  const lines = text.split("\n");
  const out = [];
  let fenceChar = null;
  let fenceLen = 0;

  for (const line of lines) {
    const trimmed = line.replace(/^[ ]{0,3}/, "");
    if (!fenceChar) {
      const open = trimmed.match(/^(`{3,}|~{3,})/);
      if (open) {
        fenceChar = open[1][0];
        fenceLen = open[1].length;
        out.push("");
        continue;
      }
      out.push(line);
    } else {
      const close = trimmed.match(new RegExp(`^${fenceChar}{${fenceLen},}[ \\t]*$`));
      if (close) {
        fenceChar = null;
        fenceLen = 0;
      }
      out.push("");
    }
  }
  return out.join("\n");
}

function stripInlineCode(text) {
  return text.replace(/(`+)[^`\n]*?\1/g, "");
}

function collectMarkdownFiles(dir) {
  if (!existsSync(dir)) return [];
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectMarkdownFiles(full));
    } else if (entry.name.endsWith(".md")) {
      files.push(full);
    }
  }
  return files.sort();
}

function checkOrderedLists(text, label, errors) {
  const lines = stripFencedCode(text).split("\n");
  let prevNum = null;
  let prevIndent = null;
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^(\s*)(\d+)\.\s+/);
    if (match) {
      const indent = match[1].length;
      const num = Number(match[2]);
      if (num === 1 && prevNum === 1 && prevIndent === indent) {
        errors.push(`${label}:${i + 1}: repeated "1." ordered-list marker`);
      }
      prevNum = num;
      prevIndent = indent;
    } else if (/^\S/.test(lines[i]) && lines[i].trim() !== "") {
      prevNum = null;
      prevIndent = null;
    }
  }
}

function checkLinks(filePath, content, label, errors) {
  const stripped = stripInlineCode(stripFencedCode(content));
  const linkRe = /(?<!!)\[[^\]]*\]\(([^)]+)\)/g;
  let match;
  while ((match = linkRe.exec(stripped)) !== null) {
    const rawTarget = match[1].trim().replace(/^<|>$/g, "").split(/\s+/)[0];
    if (/^(https?:|mailto:|#)/.test(rawTarget)) continue;
    if (/[{}<>]/.test(rawTarget)) continue;
    const [filePart] = rawTarget.split("#");
    if (!filePart) continue;
    const resolved = resolve(dirname(filePath), filePart);
    if (!existsSync(resolved)) {
      errors.push(`${label}: broken relative link -> ${rawTarget}`);
    }
  }
}

export function lintSkill(skillDir, rootDir = process.cwd()) {
  const errors = [];
  const dirName = skillDir.split("/").pop();
  const relSkillDir = relative(rootDir, skillDir) || dirName;
  const skillFile = join(skillDir, "SKILL.md");
  const skillLabel = join(relSkillDir, "SKILL.md");

  if (!existsSync(skillFile)) {
    return [`${relSkillDir}: missing SKILL.md`];
  }

  const content = readFileSync(skillFile, "utf8");
  const fm = parseFrontmatter(content);
  if (!fm) {
    return [`${skillLabel}: missing YAML frontmatter`];
  }

  if (!fm.name) {
    errors.push(`${skillLabel}: missing frontmatter "name"`);
  } else if (fm.name !== dirName) {
    errors.push(`${skillLabel}: frontmatter name "${fm.name}" does not match directory "${dirName}"`);
  }

  if (!fm.description) {
    errors.push(`${skillLabel}: missing frontmatter "description"`);
  } else if (!fm.disableModelInvocation && !TRIGGER_RE.test(fm.description)) {
    errors.push(`${skillLabel}: model-invocable description lacks an explicit trigger phrase (e.g., "Use when ...")`);
  }

  if (!fm.modelTier) {
    errors.push(`${skillLabel}: missing "metadata.model-tier"`);
  } else if (!VALID_TIERS.has(fm.modelTier)) {
    errors.push(`${skillLabel}: invalid metadata.model-tier "${fm.modelTier}"`);
  }

  const bodyLines = fm.body.split("\n").length;
  if (bodyLines > MAX_BODY_LINES) {
    errors.push(`${skillLabel}: body has ${bodyLines} lines (max ${MAX_BODY_LINES})`);
  }

  if (fm.allowedTools) {
    for (const { re, label } of UNSAFE_ALLOWED_TOOLS) {
      if (re.test(fm.allowedTools)) {
        errors.push(`${skillLabel}: unsafe allowed-tools entry (${label})`);
      }
    }
  }

  const refFiles = collectMarkdownFiles(join(skillDir, "references"));
  const allFiles = [skillFile, ...refFiles];
  const fileContents = new Map(allFiles.map((f) => [f, readFileSync(f, "utf8")]));

  for (const [filePath, text] of fileContents) {
    const label = relative(rootDir, filePath) || filePath;
    const checkText = filePath === skillFile ? fm.body : text;
    checkOrderedLists(checkText, label, errors);
    checkLinks(filePath, checkText, label, errors);
  }

  if (fm.argumentHint) {
    const flags = new Set([...fm.argumentHint.matchAll(/--[a-z][a-z0-9-]*/g)].map((m) => m[0]));
    const combinedBody = [fm.body, ...refFiles.map((f) => fileContents.get(f))].join("\n");
    for (const flag of flags) {
      if (!combinedBody.includes(flag)) {
        errors.push(`${skillLabel}: argument-hint flag "${flag}" is not documented in SKILL.md or references/`);
      }
    }
  }

  if (refFiles.length > 0) {
    const combined = [...fileContents.values()].join("\n");
    for (const refPath of refFiles) {
      const relFromSkill = relative(skillDir, refPath);
      const baseName = refPath.split("/").pop();
      if (!combined.includes(relFromSkill) && !combined.includes(baseName)) {
        errors.push(`${relative(rootDir, refPath)}: unreferenced file in references/`);
      }
    }
  }

  return errors;
}

export function lintRepo(rootDir, skillRoots = [".agents/skills", ".pi/agent/skills"]) {
  const errors = [];
  let checked = 0;

  for (const relRoot of skillRoots) {
    const absRoot = resolve(rootDir, relRoot);
    if (!existsSync(absRoot)) continue;
    for (const entry of readdirSync(absRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "shared") continue;
      checked += 1;
      errors.push(...lintSkill(join(absRoot, entry.name), rootDir));
    }
  }

  return { checked, errors };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const { checked, errors } = lintRepo(rootDir);
  if (errors.length > 0) {
    for (const err of errors) console.error(`❌ ${err}`);
    console.error(`\nSkill lint failed: ${errors.length} issue(s) across ${checked} skills.`);
    process.exit(1);
  }
  console.log(`✅ Checked ${checked} skills: no issues found.`);
}
