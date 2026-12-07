#!/usr/bin/env node
// Read-only GitHub PR state snapshot and CI/bot polling helper for pr-monitor.
// Uses only Node built-ins and the `gh` CLI. Performs zero GitHub mutations.
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const LOG_MARKER = "<!-- pr-monitor:log -->";
const THREADS_QUERY = `
query($owner: String!, $name: String!, $pr: Int!, $cursor: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $pr) {
      reviewThreads(first: 100, after: $cursor) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id
          isResolved
          isOutdated
          path
          line
          firstComment: comments(first: 1) {
            nodes { databaseId }
          }
          comments(last: 20) {
            nodes {
              databaseId
              author { login }
              body
              createdAt
              url
            }
          }
        }
      }
    }
  }
}
`;

export function parsePrUrl(url) {
  const match = String(url || "").match(/\/([^/]+)\/([^/]+)\/pull\/(\d+)/);
  if (!match) {
    throw new Error(`Could not parse owner/repo/number from PR URL: ${url}`);
  }
  return { owner: match[1], repo: match[2], number: Number(match[3]) };
}

export function defaultRunGh(args) {
  const res = spawnSync("gh", args, { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
  return {
    status: res.status ?? 1,
    stdout: res.stdout || "",
    stderr: res.stderr || (res.error ? String(res.error) : ""),
  };
}

function ghJson(runGh, args, { allowNoChecks = false } = {}) {
  const res = runGh(args);
  if (res.status !== 0) {
    if (allowNoChecks && /no checks reported/i.test(`${res.stderr}\n${res.stdout}`)) {
      return [];
    }
    throw new Error(`gh ${args.join(" ")} failed (${res.status}): ${res.stderr.trim() || res.stdout.trim()}`);
  }
  const trimmed = res.stdout.trim();
  if (!trimmed) return [];
  return JSON.parse(trimmed);
}

function isAfter(isoTimestamp, sinceMs) {
  if (sinceMs == null) return true;
  const ms = Date.parse(isoTimestamp || "");
  return Number.isFinite(ms) && ms > sinceMs;
}

export function hasPendingBotReviewer(reviewRequests = []) {
  return reviewRequests.some((req) => {
    const login = String(req?.login || req?.slug || req?.name || "").toLowerCase();
    const type = String(req?.__typename || req?.type || "").toLowerCase();
    return type === "bot" || login.endsWith("[bot]");
  });
}

export function isBotPlaceholderComment(comment) {
  const login = String(comment?.user?.login || comment?.author || "").toLowerCase();
  const type = String(comment?.user?.type || "").toLowerCase();
  if (type !== "bot" && !login.endsWith("[bot]")) return false;
  const body = String(comment?.body || "").trim();
  if (!body || body.length > 600) return false;
  return (
    /^\*{0,2}[a-z0-9 _-]+ is (?:working|reviewing|analyzing)(?:…|\.{3})/i.test(body) ||
    /i['’]ll analyze this and get back to you/i.test(body)
  );
}

function fetchCheckRunAnnotations(runGh, { owner, repo, number, headRefOid }) {
  if (!headRefOid) return [];
  const filesRaw = ghJson(runGh, ["api", `repos/${owner}/${repo}/pulls/${number}/files`, "--paginate", "--slurp"]);
  const changedFiles = new Set(
    (Array.isArray(filesRaw) ? filesRaw.flat() : []).map((f) => f?.filename).filter(Boolean),
  );
  if (changedFiles.size === 0) return [];

  const checkRunsRaw = ghJson(runGh, [
    "api",
    `repos/${owner}/${repo}/commits/${headRefOid}/check-runs?filter=latest`,
    "--paginate",
    "--slurp",
  ]);
  const checkRuns = (Array.isArray(checkRunsRaw) ? checkRunsRaw : [checkRunsRaw]).flatMap(
    (page) => page?.check_runs || [],
  );

  const annotations = [];
  for (const run of checkRuns) {
    if ((run?.output?.annotations_count || 0) <= 0) continue;
    const annRaw = ghJson(runGh, [
      "api",
      `repos/${owner}/${repo}/check-runs/${run.id}/annotations`,
      "--paginate",
      "--slurp",
    ]);
    const items = Array.isArray(annRaw) ? annRaw.flat() : [];
    for (const a of items) {
      if (!a?.path || a.path === ".github" || !changedFiles.has(a.path)) continue;
      annotations.push({
        checkName: run.name || "unknown",
        checkId: run.id,
        checkConclusion: run.conclusion || null,
        path: a.path,
        startLine: a.start_line ?? null,
        endLine: a.end_line ?? null,
        level: a.annotation_level || "warning",
        title: a.title || "",
        message: a.message || "",
      });
    }
  }
  return annotations;
}

export function fetchSnapshot({
  prRef = null,
  since = null,
  ignoreActor = null,
  includeAnnotations = false,
  runGh = defaultRunGh,
} = {}) {
  const sinceMs = since ? Date.parse(since) : null;
  if (since && !Number.isFinite(sinceMs)) {
    throw new Error(`Invalid --since timestamp: ${since}`);
  }
  const ignored = ignoreActor ? String(ignoreActor).toLowerCase() : null;
  const isIgnoredActor = (login) => Boolean(ignored && String(login || "").toLowerCase() === ignored);

  const viewArgs = [
    "pr",
    "view",
    ...(prRef ? [String(prRef)] : []),
    "--json",
    "number,url,title,state,headRefName,headRefOid,baseRefName,reviewDecision,reviewRequests",
  ];
  const prData = ghJson(runGh, viewArgs);
  const { owner, repo, number } = parsePrUrl(prData.url);

  const checksRaw = ghJson(
    runGh,
    ["pr", "checks", String(prRef || number), "--json", "name,state,bucket,link,completedAt"],
    { allowNoChecks: true },
  );
  const checks = Array.isArray(checksRaw) ? checksRaw : [];
  const failingChecks = checks.filter((c) => c.bucket === "fail" || c.bucket === "cancel");
  const pendingChecks = checks.filter((c) => c.bucket === "pending");
  const annotations =
    includeAnnotations && checks.length > 0 && pendingChecks.length === 0
      ? fetchCheckRunAnnotations(runGh, { owner, repo, number, headRefOid: prData.headRefOid })
      : [];

  const unresolvedThreads = [];
  let cursor = null;
  while (true) {
    const gqlArgs = [
      "api",
      "graphql",
      "-F",
      `owner=${owner}`,
      "-F",
      `name=${repo}`,
      "-F",
      `pr=${number}`,
      "-f",
      `query=${THREADS_QUERY}`,
    ];
    if (cursor) gqlArgs.push("-F", `cursor=${cursor}`);
    const page = ghJson(runGh, gqlArgs);
    const conn = page?.data?.repository?.pullRequest?.reviewThreads;
    for (const node of conn?.nodes || []) {
      if (node.isResolved) continue;
      const comments = (node.comments?.nodes || []).map((c) => ({
        databaseId: c.databaseId,
        author: c.author?.login || "unknown",
        body: c.body,
        createdAt: c.createdAt,
        url: c.url,
      }));
      const rootDatabaseId = node.firstComment?.nodes?.[0]?.databaseId ?? comments[0]?.databaseId ?? null;
      const hasNewComment =
        sinceMs == null
          ? comments.some((c) => !isIgnoredActor(c.author))
          : comments.some((c) => !isIgnoredActor(c.author) && isAfter(c.createdAt, sinceMs));
      unresolvedThreads.push({
        id: node.id,
        path: node.path,
        line: node.line,
        isOutdated: node.isOutdated,
        rootDatabaseId,
        hasNewComment,
        comments,
      });
    }
    if (!conn?.pageInfo?.hasNextPage || !conn.pageInfo.endCursor) break;
    cursor = conn.pageInfo.endCursor;
  }

  const reviewsRaw = ghJson(runGh, ["api", `repos/${owner}/${repo}/pulls/${number}/reviews`, "--paginate", "--slurp"]);
  const reviewsFlat = Array.isArray(reviewsRaw) ? reviewsRaw.flat() : [];
  const reviews = reviewsFlat
    .map((r) => ({
      id: r.id,
      user: r.user?.login || "unknown",
      state: r.state,
      submittedAt: r.submitted_at,
      body: r.body || "",
    }))
    .filter((r) => !isIgnoredActor(r.user) && isAfter(r.submittedAt, sinceMs));

  const commentsRaw = ghJson(runGh, ["api", `repos/${owner}/${repo}/issues/${number}/comments`, "--paginate", "--slurp"]);
  const commentsFlat = Array.isArray(commentsRaw) ? commentsRaw.flat() : [];
  let amendmentLog = null;
  const comments = [];
  for (const c of commentsFlat) {
    const body = c.body || "";
    if (body.includes(LOG_MARKER)) {
      amendmentLog = { id: c.id, body, updatedAt: c.updated_at };
      continue;
    }
    if (
      !isIgnoredActor(c.user?.login) &&
      (isAfter(c.created_at, sinceMs) || isAfter(c.updated_at, sinceMs)) &&
      !isBotPlaceholderComment(c)
    ) {
      comments.push({
        id: c.id,
        user: c.user?.login || "unknown",
        createdAt: c.created_at,
        updatedAt: c.updated_at,
        body,
      });
    }
  }

  return {
    pr: {
      owner,
      repo,
      number,
      url: prData.url,
      title: prData.title,
      state: prData.state,
      headRefName: prData.headRefName,
      headRefOid: prData.headRefOid,
      baseRefName: prData.baseRefName,
      reviewDecision: prData.reviewDecision,
      reviewRequests: prData.reviewRequests || [],
    },
    checks: {
      total: checks.length,
      failing: failingChecks,
      pending: pendingChecks,
      all: checks,
    },
    annotations,
    unresolvedThreads,
    reviews,
    comments,
    amendmentLog,
  };
}

export function hasNewActionableFeedback(snapshot, { since = null } = {}) {
  if (snapshot.checks.failing.length > 0) return "failing CI check(s)";
  if (since) {
    if (snapshot.unresolvedThreads.some((t) => t.hasNewComment)) return "new inline review comment(s)";
    if (snapshot.reviews.some((r) => r.body.trim() || r.state === "CHANGES_REQUESTED")) {
      return "new review feedback";
    }
    if (snapshot.comments.length > 0) return "new PR comment(s)";
  }
  return null;
}

export function latestCheckCompletedAt(checks = []) {
  let latest = null;
  for (const check of checks) {
    const ms = Date.parse(check?.completedAt || "");
    if (Number.isFinite(ms) && ms > 0 && (latest == null || ms > latest)) {
      latest = ms;
    }
  }
  return latest;
}

export async function watchPr({
  prRef = null,
  since = null,
  ignoreActor = null,
  includeAnnotations = false,
  quietMinutes = 2,
  maxWaitMinutes = 10,
  explicitPostCiWait = false,
  ciWaitMinutes = 30,
  intervalSeconds = 30,
  runGh = defaultRunGh,
  now = () => Date.now(),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
} = {}) {
  const startMs = now();
  const effectiveSince = since || new Date(startMs).toISOString();
  const ciDeadlineMs = startMs + ciWaitMinutes * 60_000;
  let ciSettledAt = null;
  let recheckedEmptyChecks = false;
  let polls = 0;

  const finish = (status, reason, snapshot) => ({
    status,
    reason,
    polls,
    elapsedSeconds: Math.max(0, Math.round((now() - startMs) / 1000)),
    snapshot,
  });

  while (true) {
    polls += 1;
    const snapshot = fetchSnapshot({
      prRef,
      since: effectiveSince,
      ignoreActor,
      includeAnnotations,
      runGh,
    });
    if (snapshot.pr.state !== "OPEN") {
      return finish("closed", `PR state is ${snapshot.pr.state}`, snapshot);
    }

    const actionable = hasNewActionableFeedback(snapshot, { since: effectiveSince });
    if (actionable) {
      return finish("actionable", actionable, snapshot);
    }

    const currentMs = now();
    const botPending = hasPendingBotReviewer(snapshot.pr.reviewRequests);
    if (snapshot.checks.total === 0 && ciSettledAt == null) {
      if (!recheckedEmptyChecks) {
        recheckedEmptyChecks = true;
        await sleep(Math.min(intervalSeconds, 15) * 1000);
        continue;
      }
      if (!botPending && !explicitPostCiWait) {
        return finish("clean", "no CI checks or pending bots after recheck", snapshot);
      }
    }

    if (snapshot.checks.pending.length > 0) {
      ciSettledAt = null;
      if (currentMs >= ciDeadlineMs) {
        return finish("timeout", `CI checks still pending after ${ciWaitMinutes}m`, snapshot);
      }
      await sleep(intervalSeconds * 1000);
      continue;
    }

    if (includeAnnotations && snapshot.annotations.length > 0) {
      return finish("actionable", "check-run annotation(s)", snapshot);
    }

    if (ciSettledAt == null) {
      const completedAt = latestCheckCompletedAt(snapshot.checks.all);
      ciSettledAt = completedAt != null && completedAt <= currentMs ? completedAt : currentMs;
    }
    const windowMinutes = botPending || explicitPostCiWait ? maxWaitMinutes : quietMinutes;
    const remainingMs = ciSettledAt + windowMinutes * 60_000 - currentMs;
    if (remainingMs <= 0) {
      return finish(
        "clean",
        botPending
          ? `no new feedback after ${maxWaitMinutes}m post-CI bot wait`
          : `quiet for ${windowMinutes}m after CI settled`,
        snapshot,
      );
    }

    await sleep(Math.min(intervalSeconds * 1000, remainingMs));
  }
}

const ALLOWED_FLAGS = new Set([
  "pr",
  "since",
  "ignore-actor",
  "quiet-minutes",
  "max-wait-minutes",
  "post-ci-wait",
  "interval-seconds",
]);
const BOOLEAN_FLAGS = new Set(["annotations"]);

export function parseArgs(argv) {
  const [command, ...rest] = argv;
  const opts = {};
  for (const arg of rest) {
    const boolMatch = arg.match(/^--([a-z-]+)$/);
    if (boolMatch && BOOLEAN_FLAGS.has(boolMatch[1])) {
      opts[boolMatch[1]] = true;
      continue;
    }
    const m = arg.match(/^--([a-z-]+)=(.+)$/);
    if (!m || !ALLOWED_FLAGS.has(m[1])) {
      throw new Error(`Invalid or unknown flag: ${arg} (use --key=value)`);
    }
    opts[m[1]] = m[2];
  }
  return { command, opts };
}

function parsePositiveNumber(name, raw, fallback) {
  if (raw == null) return fallback;
  const val = Number(raw);
  if (!Number.isFinite(val) || val < 0) {
    throw new Error(`Invalid numeric value for --${name}: ${raw}`);
  }
  return val;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { command, opts } = parseArgs(process.argv.slice(2));
    if (command === "snapshot") {
      const snap = fetchSnapshot({
        prRef: opts.pr || null,
        since: opts.since || null,
        ignoreActor: opts["ignore-actor"] || null,
        includeAnnotations: Boolean(opts.annotations),
      });
      console.log(JSON.stringify(snap, null, 2));
    } else if (command === "watch") {
      const explicitPostCiWait = opts["post-ci-wait"] != null;
      const maxWait = opts["post-ci-wait"] ?? opts["max-wait-minutes"];
      const res = await watchPr({
        prRef: opts.pr || null,
        since: opts.since || null,
        ignoreActor: opts["ignore-actor"] || null,
        includeAnnotations: Boolean(opts.annotations),
        quietMinutes: parsePositiveNumber("quiet-minutes", opts["quiet-minutes"], 2),
        maxWaitMinutes: parsePositiveNumber("max-wait-minutes", maxWait, 10),
        explicitPostCiWait,
        intervalSeconds: parsePositiveNumber("interval-seconds", opts["interval-seconds"], 30),
      });
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.error("Usage: pr-state.mjs <snapshot|watch> [--pr=<ref>] [--since=<iso>] [--ignore-actor=<login>] [--annotations] [--quiet-minutes=2] [--max-wait-minutes=10] [--post-ci-wait=<minutes>] [--interval-seconds=30]");
      process.exit(2);
    }
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
