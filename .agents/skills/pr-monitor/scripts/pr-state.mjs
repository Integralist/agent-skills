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
          comments(first: 20) {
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
    return type === "bot" || login.endsWith("[bot]") || login.includes("bot");
  });
}

export function fetchSnapshot({ prRef = null, since = null, runGh = defaultRunGh } = {}) {
  const sinceMs = since ? Date.parse(since) : null;
  if (since && !Number.isFinite(sinceMs)) {
    throw new Error(`Invalid --since timestamp: ${since}`);
  }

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
      const hasNewComment = sinceMs == null || comments.some((c) => isAfter(c.createdAt, sinceMs));
      unresolvedThreads.push({
        id: node.id,
        path: node.path,
        line: node.line,
        isOutdated: node.isOutdated,
        rootDatabaseId: comments[0]?.databaseId ?? null,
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
    .filter((r) => isAfter(r.submittedAt, sinceMs));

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
    if (isAfter(c.created_at, sinceMs)) {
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

export async function watchPr({
  prRef = null,
  since = null,
  quietMinutes = 2,
  maxWaitMinutes = 10,
  ciWaitMinutes = 30,
  intervalSeconds = 30,
  runGh = defaultRunGh,
  now = () => Date.now(),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
} = {}) {
  const startMs = now();
  const ciDeadlineMs = startMs + ciWaitMinutes * 60_000;
  let ciSettledAt = null;
  let recheckedEmptyChecks = false;

  while (true) {
    const snapshot = fetchSnapshot({ prRef, since, runGh });
    if (snapshot.pr.state !== "OPEN") {
      return { status: "closed", reason: `PR state is ${snapshot.pr.state}`, snapshot };
    }

    const actionable = hasNewActionableFeedback(snapshot, { since });
    if (actionable) {
      return { status: "actionable", reason: actionable, snapshot };
    }

    const currentMs = now();
    if (snapshot.checks.total === 0 && !recheckedEmptyChecks && ciSettledAt == null) {
      recheckedEmptyChecks = true;
      await sleep(Math.min(intervalSeconds, 15) * 1000);
      continue;
    }

    if (snapshot.checks.pending.length > 0) {
      if (currentMs >= ciDeadlineMs) {
        return { status: "timeout", reason: `CI checks still pending after ${ciWaitMinutes}m`, snapshot };
      }
      await sleep(intervalSeconds * 1000);
      continue;
    }

    if (ciSettledAt == null) ciSettledAt = currentMs;
    const botPending = hasPendingBotReviewer(snapshot.pr.reviewRequests);
    const windowMinutes = botPending ? maxWaitMinutes : quietMinutes;
    if (currentMs - ciSettledAt >= windowMinutes * 60_000) {
      return {
        status: "clean",
        reason: botPending
          ? `no new feedback after ${maxWaitMinutes}m post-CI bot wait`
          : `quiet for ${quietMinutes}m after CI settled`,
        snapshot,
      };
    }

    await sleep(intervalSeconds * 1000);
  }
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const opts = {};
  for (const arg of rest) {
    const m = arg.match(/^--([a-z-]+)=(.+)$/);
    if (m) opts[m[1]] = m[2];
  }
  return { command, opts };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { command, opts } = parseArgs(process.argv.slice(2));
  try {
    if (command === "snapshot") {
      const snap = fetchSnapshot({ prRef: opts.pr || null, since: opts.since || null });
      console.log(JSON.stringify(snap, null, 2));
    } else if (command === "watch") {
      const res = await watchPr({
        prRef: opts.pr || null,
        since: opts.since || null,
        quietMinutes: opts["quiet-minutes"] ? Number(opts["quiet-minutes"]) : 2,
        maxWaitMinutes: opts["max-wait-minutes"] ? Number(opts["max-wait-minutes"]) : 10,
        intervalSeconds: opts["interval-seconds"] ? Number(opts["interval-seconds"]) : 30,
      });
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.error("Usage: pr-state.mjs <snapshot|watch> [--pr=<ref>] [--since=<iso>] [--quiet-minutes=2] [--max-wait-minutes=10] [--interval-seconds=30]");
      process.exit(2);
    }
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
