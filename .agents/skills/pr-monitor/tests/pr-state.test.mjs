import assert from "node:assert/strict";
import test from "node:test";
import {
  fetchSnapshot,
  hasPendingBotReviewer,
  isBotPlaceholderComment,
  latestCheckCompletedAt,
  parseArgs,
  parsePrUrl,
  watchPr,
} from "../scripts/pr-state.mjs";

function makeMockGh({
  pr = {},
  checks = [],
  noChecksExit = false,
  files = [],
  checkRuns = [],
  annotationsByCheckId = {},
  threadPages = [{ nodes: [], pageInfo: { hasNextPage: false, endCursor: null } }],
  reviews = [],
  comments = [],
} = {}) {
  let gqlCalls = 0;
  const prPayload = {
    number: 42,
    url: "https://github.com/acme/demo/pull/42",
    title: "Fix thing",
    state: "OPEN",
    headRefName: "feat/fix",
    headRefOid: "abc1234",
    baseRefName: "main",
    reviewDecision: "",
    reviewRequests: [],
    ...pr,
  };
  return (args) => {
    if (args[0] === "pr" && args[1] === "view") {
      return { status: 0, stdout: JSON.stringify(prPayload), stderr: "" };
    }
    if (args[0] === "pr" && args[1] === "checks") {
      if (noChecksExit) return { status: 1, stdout: "", stderr: "no checks reported on the 'feat/fix' branch" };
      return { status: 0, stdout: JSON.stringify(checks), stderr: "" };
    }
    if (args[0] === "api" && args[1] === "graphql") {
      const page = threadPages[Math.min(gqlCalls++, threadPages.length - 1)];
      return {
        status: 0,
        stdout: JSON.stringify({ data: { repository: { pullRequest: { reviewThreads: page } } } }),
        stderr: "",
      };
    }
    if (args[0] === "api" && args[1].endsWith("/reviews")) {
      return { status: 0, stdout: JSON.stringify([reviews]), stderr: "" };
    }
    if (args[0] === "api" && args[1].endsWith("/comments")) {
      return { status: 0, stdout: JSON.stringify([comments]), stderr: "" };
    }
    if (args[0] === "api" && args[1].endsWith("/files")) {
      return { status: 0, stdout: JSON.stringify([files]), stderr: "" };
    }
    if (args[0] === "api" && args[1].includes("/check-runs?filter=latest")) {
      return { status: 0, stdout: JSON.stringify([{ total_count: checkRuns.length, check_runs: checkRuns }]), stderr: "" };
    }
    const annMatch = args[0] === "api" && args[1].match(/\/check-runs\/(\d+)\/annotations$/);
    if (annMatch) {
      return { status: 0, stdout: JSON.stringify([annotationsByCheckId[Number(annMatch[1])] || []]), stderr: "" };
    }
    return { status: 1, stdout: "", stderr: `unexpected gh args: ${args.join(" ")}` };
  };
}

test("parsePrUrl extracts owner, repo, and number", () => {
  assert.deepEqual(parsePrUrl("https://github.com/acme/demo/pull/42"), {
    owner: "acme",
    repo: "demo",
    number: 42,
  });
});

test("fetchSnapshot paginates unresolved threads, isolates amendment log, and filters by --since", () => {
  const runGh = makeMockGh({
    checks: [
      { name: "lint", state: "COMPLETED", bucket: "pass", link: "", completedAt: "2026-11-20T10:00:00Z" },
      { name: "test", state: "COMPLETED", bucket: "fail", link: "", completedAt: "2026-11-20T10:01:00Z" },
    ],
    threadPages: [
      {
        pageInfo: { hasNextPage: true, endCursor: "c1" },
        nodes: [
          { id: "t-resolved", isResolved: true, isOutdated: false, path: "a.go", line: 1, comments: { nodes: [] } },
          {
            id: "t-old",
            isResolved: false,
            isOutdated: false,
            path: "a.go",
            line: 10,
            comments: { nodes: [{ databaseId: 101, author: { login: "alice" }, body: "old", createdAt: "2026-11-20T09:00:00Z", url: "u1" }] },
          },
        ],
      },
      {
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [
          {
            id: "t-new",
            isResolved: false,
            isOutdated: false,
            path: "b.go",
            line: 20,
            comments: { nodes: [{ databaseId: 202, author: { login: "bob" }, body: "fix this", createdAt: "2026-11-20T10:05:00Z", url: "u2" }] },
          },
        ],
      },
    ],
    reviews: [
      { id: 1, user: { login: "alice" }, state: "COMMENTED", submitted_at: "2026-11-20T09:00:00Z", body: "earlier" },
      { id: 2, user: { login: "coderabbitai[bot]" }, state: "CHANGES_REQUESTED", submitted_at: "2026-11-20T10:06:00Z", body: "nit" },
    ],
    comments: [
      { id: 90, user: { login: "me" }, created_at: "2026-11-20T09:00:00Z", updated_at: "2026-11-20T09:00:00Z", body: "<!-- pr-monitor:log -->\nlog" },
      { id: 91, user: { login: "bot" }, created_at: "2026-11-20T10:07:00Z", updated_at: "2026-11-20T10:07:00Z", body: "cap reached" },
    ],
  });

  const snap = fetchSnapshot({ since: "2026-11-20T10:00:00Z", runGh });
  assert.equal(snap.checks.failing.length, 1);
  assert.equal(snap.unresolvedThreads.length, 2);
  assert.equal(snap.unresolvedThreads[0].hasNewComment, false);
  assert.equal(snap.unresolvedThreads[1].rootDatabaseId, 202);
  assert.equal(snap.unresolvedThreads[1].hasNewComment, true);
  assert.equal(snap.reviews.length, 1);
  assert.equal(snap.amendmentLog.id, 90);
  assert.equal(snap.comments.length, 1);
  assert.equal(snap.comments[0].id, 91);
});

test("watchPr short-circuits after one 15s recheck when repo has no CI checks and no pending bots", async () => {
  let clock = 1_000_000;
  const slept = [];
  const res = await watchPr({
    since: "2026-11-20T10:00:00Z",
    quietMinutes: 2,
    intervalSeconds: 30,
    runGh: makeMockGh({ noChecksExit: true }),
    now: () => clock,
    sleep: async (ms) => {
      slept.push(ms);
      clock += ms;
    },
  });
  assert.equal(res.status, "clean");
  assert.match(res.reason, /no CI checks/);
  assert.deepEqual(slept, [15_000]);
  assert.equal(res.polls, 2);
  assert.equal(res.elapsedSeconds, 15);
});

test("watchPr honors explicitPostCiWait even when no CI checks exist", async () => {
  let clock = 1_000_000;
  const res = await watchPr({
    since: "2026-11-20T10:00:00Z",
    maxWaitMinutes: 1,
    explicitPostCiWait: true,
    intervalSeconds: 30,
    runGh: makeMockGh({ noChecksExit: true }),
    now: () => clock,
    sleep: async (ms) => { clock += ms; },
  });
  assert.equal(res.status, "clean");
  assert.equal(res.elapsedSeconds, 75);
});

test("watchPr exits early when a delayed bot review arrives during the post-CI window", async () => {
  let clock = 1_000_000;
  let poll = 0;
  const res = await watchPr({
    since: "2026-11-20T10:00:00Z",
    quietMinutes: 2,
    maxWaitMinutes: 10,
    intervalSeconds: 30,
    runGh: (args) => {
      if (args[0] === "pr" && args[1] === "view") poll += 1;
      return makeMockGh({
        pr: { reviewRequests: [{ login: "coderabbitai[bot]" }] },
        checks: [{ name: "ci", state: "COMPLETED", bucket: "pass", link: "", completedAt: "2026-11-20T10:01:00Z" }],
        reviews: poll >= 3 ? [{ id: 9, user: { login: "coderabbitai[bot]" }, state: "COMMENTED", submitted_at: "2026-11-20T10:02:00Z", body: "Found bug" }] : [],
      })(args);
    },
    now: () => clock,
    sleep: async (ms) => { clock += ms; },
  });
  assert.equal(res.status, "actionable");
  assert.match(res.reason, /new review feedback/);
  assert.equal(poll, 3);
});

test("ignoreActor prevents self-authored comments from triggering watchPr", async () => {
  let clock = 1_000_000;
  const res = await watchPr({
    since: "2026-11-20T10:00:00Z",
    ignoreActor: "Integralist",
    quietMinutes: 1,
    intervalSeconds: 30,
    runGh: makeMockGh({
      checks: [{ name: "ci", state: "COMPLETED", bucket: "pass", link: "", completedAt: "2026-11-20T10:00:10Z" }],
      comments: [{ id: 1, user: { login: "integralist" }, created_at: "2026-11-20T10:00:20Z", updated_at: "2026-11-20T10:00:20Z", body: "@bot review" }],
    }),
    now: () => clock,
    sleep: async (ms) => { clock += ms; },
  });
  assert.equal(res.status, "clean");
  assert.equal(res.elapsedSeconds, 60);
  assert.equal(res.polls, 3);
});

test("watchPr defaults --since to start time, rejects unknown flags, and avoids human bot-substring false positives", async () => {
  assert.throws(() => parseArgs(["watch", "--unknown=1"]), /Invalid or unknown flag/);
  assert.equal(hasPendingBotReviewer([{ login: "talbot" }]), false);
  assert.equal(hasPendingBotReviewer([{ login: "coderabbitai[bot]" }]), true);

  let clock = Date.parse("2026-11-20T10:00:00Z");
  const res = await watchPr({
    runGh: makeMockGh({
      checks: [{ name: "ci", state: "COMPLETED", bucket: "pass", link: "", completedAt: "2026-11-20T10:00:05Z" }],
      comments: [{ id: 5, user: { login: "alice" }, created_at: "2026-11-20T10:00:10Z", updated_at: "2026-11-20T10:00:10Z", body: "Please check" }],
    }),
    now: () => clock,
    sleep: async (ms) => { clock += ms; },
  });
  assert.equal(res.status, "actionable");
});

test("isBotPlaceholderComment matches bot working placeholders without matching humans or final reviews", () => {
  assert.equal(
    isBotPlaceholderComment({
      user: { login: "github-actions[bot]" },
      body: "**Claude Code is working…**\n\nI'll analyze this and get back to you.",
    }),
    true,
  );
  assert.equal(
    isBotPlaceholderComment({
      user: { login: "coderabbitai[bot]" },
      body: "CodeRabbit is reviewing...",
    }),
    true,
  );
  assert.equal(
    isBotPlaceholderComment({
      user: { login: "alice" },
      body: "CI is working... please hold",
    }),
    false,
  );
  assert.equal(
    isBotPlaceholderComment({
      user: { login: "github-actions[bot]" },
      body: "Review complete: found a bug in Makefile.",
    }),
    false,
  );
});

test("watchPr ignores bot working placeholder and wakes up when that comment is edited with final review", async () => {
  let clock = Date.parse("2026-11-20T10:00:00Z");
  let poll = 0;
  const res = await watchPr({
    since: "2026-11-20T10:00:00Z",
    quietMinutes: 2,
    intervalSeconds: 30,
    runGh: (args) => {
      if (args[0] === "pr" && args[1] === "view") poll += 1;
      const comment =
        poll < 3
          ? {
              id: 77,
              user: { login: "github-actions[bot]" },
              created_at: "2026-11-20T10:00:05Z",
              updated_at: "2026-11-20T10:00:05Z",
              body: "**Claude Code is working…**\n\nI'll analyze this and get back to you.",
            }
          : {
              id: 77,
              user: { login: "github-actions[bot]" },
              created_at: "2026-11-20T10:00:05Z",
              updated_at: "2026-11-20T10:01:00Z",
              body: "Found one issue in Makefile.",
            };
      return makeMockGh({
        checks: [{ name: "code-review", state: poll < 3 ? "IN_PROGRESS" : "COMPLETED", bucket: poll < 3 ? "pending" : "pass", link: "", completedAt: poll < 3 ? "" : "2026-11-20T10:01:05Z" }],
        comments: [comment],
      })(args);
    },
    now: () => clock,
    sleep: async (ms) => { clock += ms; },
  });
  assert.equal(res.status, "actionable");
  assert.equal(res.reason, "new PR comment(s)");
  assert.equal(poll, 3);
  assert.equal(res.snapshot.comments.length, 1);
  assert.equal(res.snapshot.comments[0].body, "Found one issue in Makefile.");
});

test("fetchSnapshot includes comments created before --since when updated_at is after --since", () => {
  const runGh = makeMockGh({
    comments: [
      {
        id: 88,
        user: { login: "github-actions[bot]" },
        created_at: "2026-11-20T09:59:00Z",
        updated_at: "2026-11-20T10:01:00Z",
        body: "Review finished: no blocking issues.",
      },
      {
        id: 89,
        user: { login: "github-actions[bot]" },
        created_at: "2026-11-20T09:58:00Z",
        updated_at: "2026-11-20T09:58:00Z",
        body: "Old untouched comment.",
      },
    ],
  });
  const snap = fetchSnapshot({ since: "2026-11-20T10:00:00Z", runGh });
  assert.equal(snap.comments.length, 1);
  assert.equal(snap.comments[0].id, 88);
});

test("latestCheckCompletedAt returns max valid positive completedAt timestamp", () => {
  assert.equal(latestCheckCompletedAt([]), null);
  assert.equal(
    latestCheckCompletedAt([
      { name: "pending", completedAt: "0001-01-01T00:00:00Z" },
      { name: "missing", completedAt: "" },
    ]),
    null,
  );
  assert.equal(
    latestCheckCompletedAt([
      { name: "lint", completedAt: "2026-12-03T11:00:34Z" },
      { name: "review", completedAt: "2026-12-03T11:01:26Z" },
      { name: "test", completedAt: "2026-12-03T11:00:23Z" },
    ]),
    Date.parse("2026-12-03T11:01:26Z"),
  );
});

test("watchPr anchors quiet window to latest check completedAt instead of poll start time", async () => {
  // CI finished at 11:01:26Z; watch starts 90s later at 11:02:56Z with a 2m quiet window.
  let clock = Date.parse("2026-12-03T11:02:56Z");
  const slept = [];
  const res = await watchPr({
    since: "2026-12-03T11:01:26Z",
    quietMinutes: 2,
    intervalSeconds: 30,
    runGh: makeMockGh({
      checks: [
        { name: "lint", state: "COMPLETED", bucket: "pass", link: "", completedAt: "2026-12-03T11:00:34Z" },
        { name: "code-review", state: "COMPLETED", bucket: "pass", link: "", completedAt: "2026-12-03T11:01:26Z" },
      ],
    }),
    now: () => clock,
    sleep: async (ms) => {
      slept.push(ms);
      clock += ms;
    },
  });
  assert.equal(res.status, "clean");
  assert.deepEqual(slept, [30_000]);
  assert.equal(res.elapsedSeconds, 30);
  assert.equal(res.polls, 2);
});

test("watchPr resets ciSettledAt when a new check becomes pending", async () => {
  let clock = Date.parse("2026-12-03T11:01:00Z");
  let poll = 0;
  const slept = [];
  const res = await watchPr({
    since: "2026-12-03T11:00:00Z",
    quietMinutes: 1,
    intervalSeconds: 30,
    runGh: (args) => {
      if (args[0] === "pr" && args[1] === "view") poll += 1;
      const checks =
        poll === 1
          ? [{ name: "lint", state: "COMPLETED", bucket: "pass", link: "", completedAt: "2026-12-03T11:00:50Z" }]
          : poll === 2
            ? [
                { name: "lint", state: "COMPLETED", bucket: "pass", link: "", completedAt: "2026-12-03T11:00:50Z" },
                { name: "late-check", state: "IN_PROGRESS", bucket: "pending", link: "", completedAt: "0001-01-01T00:00:00Z" },
              ]
            : [
                { name: "lint", state: "COMPLETED", bucket: "pass", link: "", completedAt: "2026-12-03T11:00:50Z" },
                { name: "late-check", state: "COMPLETED", bucket: "pass", link: "", completedAt: "2026-12-03T11:01:55Z" },
              ];
      return makeMockGh({ checks })(args);
    },
    now: () => clock,
    sleep: async (ms) => {
      slept.push(ms);
      clock += ms;
    },
  });
  assert.equal(res.status, "clean");
  // Poll 1 (11:01:00): settled at 11:00:50 -> sleep 30s -> 11:01:30
  // Poll 2 (11:01:30): pending -> reset ciSettledAt -> sleep 30s -> 11:02:00
  // Poll 3 (11:02:00): settled at 11:01:55 -> remaining 55s -> sleep 30s -> 11:02:30
  // Poll 4 (11:02:30): remaining 25s -> sleep 25s -> 11:02:55
  // Poll 5 (11:02:55): remaining 0 -> clean
  assert.deepEqual(slept, [30_000, 30_000, 30_000, 25_000]);
  assert.equal(res.polls, 5);
});

test("parseArgs accepts bare --annotations and rejects invalid forms", () => {
  assert.deepEqual(parseArgs(["snapshot", "--annotations", "--pr=42"]), {
    command: "snapshot",
    opts: { annotations: true, pr: "42" },
  });
  assert.throws(() => parseArgs(["snapshot", "--annotations=true"]), /Invalid or unknown flag/);
  assert.throws(() => parseArgs(["snapshot", "--unknown"]), /Invalid or unknown flag/);
});

test("fetchSnapshot skips annotations by default and filters to PR-changed files when enabled", () => {
  const calls = [];
  const baseMock = makeMockGh({
    checks: [{ name: "Go lint", state: "COMPLETED", bucket: "pass", link: "", completedAt: "2026-12-03T11:00:00Z" }],
    files: [{ filename: "internal/app.go" }],
    checkRuns: [
      { id: 101, name: "Go lint", conclusion: "success", output: { annotations_count: 3 } },
      { id: 102, name: "Clean job", conclusion: "success", output: { annotations_count: 0 } },
    ],
    annotationsByCheckId: {
      101: [
        { path: ".github", start_line: 2, end_line: 2, annotation_level: "warning", title: "", message: "Node 20 deprecated" },
        { path: "other/untouched.go", start_line: 10, end_line: 10, annotation_level: "warning", title: "", message: "unrelated" },
        { path: "internal/app.go", start_line: 42, end_line: 42, annotation_level: "warning", title: "noctx", message: "use ListenConfig" },
      ],
    },
  });
  const runGh = (args) => {
    calls.push(args.join(" "));
    return baseMock(args);
  };

  const snapDefault = fetchSnapshot({ runGh });
  assert.deepEqual(snapDefault.annotations, []);
  assert.equal(calls.some((c) => c.includes("/check-runs")), false);

  const snapWithAnnotations = fetchSnapshot({ includeAnnotations: true, runGh });
  assert.deepEqual(snapWithAnnotations.annotations, [
    {
      checkName: "Go lint",
      checkId: 101,
      checkConclusion: "success",
      path: "internal/app.go",
      startLine: 42,
      endLine: 42,
      level: "warning",
      title: "noctx",
      message: "use ListenConfig",
    },
  ]);
  assert.equal(calls.some((c) => c.includes("/check-runs/102/annotations")), false);
});

test("watchPr defers annotation polling while checks are pending and wakes once settled", async () => {
  let clock = Date.parse("2026-12-03T11:00:00Z");
  let poll = 0;
  const checkRunsPolls = [];
  const res = await watchPr({
    since: "2026-12-03T11:00:00Z",
    includeAnnotations: true,
    quietMinutes: 2,
    intervalSeconds: 30,
    runGh: (args) => {
      if (args[0] === "pr" && args[1] === "view") poll += 1;
      if (args[0] === "api" && args[1].includes("/check-runs?filter=latest")) checkRunsPolls.push(poll);
      return makeMockGh({
        checks: [
          {
            name: "Go lint",
            state: poll < 2 ? "IN_PROGRESS" : "COMPLETED",
            bucket: poll < 2 ? "pending" : "pass",
            link: "",
            completedAt: poll < 2 ? "" : "2026-12-03T11:00:25Z",
          },
        ],
        files: [{ filename: "internal/app.go" }],
        checkRuns: [{ id: 201, name: "Go lint", conclusion: "success", output: { annotations_count: 1 } }],
        annotationsByCheckId: {
          201: [{ path: "internal/app.go", start_line: 12, end_line: 12, annotation_level: "warning", title: "", message: "errorlint" }],
        },
      })(args);
    },
    now: () => clock,
    sleep: async (ms) => { clock += ms; },
  });
  assert.equal(res.status, "actionable");
  assert.equal(res.reason, "check-run annotation(s)");
  assert.equal(poll, 2);
  assert.deepEqual(checkRunsPolls, [2]);
  assert.equal(res.snapshot.annotations.length, 1);
});

test("fetchSnapshot defers annotations while checks are pending or absent", () => {
  const calls = [];
  const runPending = (args) => {
    calls.push(args.join(" "));
    return makeMockGh({
      checks: [
        { name: "Go lint", state: "COMPLETED", bucket: "pass", link: "", completedAt: "2026-12-03T11:00:00Z" },
        { name: "E2E", state: "IN_PROGRESS", bucket: "pending", link: "", completedAt: "" },
      ],
      files: [{ filename: "internal/app.go" }],
      checkRuns: [{ id: 101, name: "Go lint", conclusion: "success", output: { annotations_count: 1 } }],
      annotationsByCheckId: {
        101: [{ path: "internal/app.go", start_line: 42, end_line: 42, annotation_level: "warning", title: "", message: "noctx" }],
      },
    })(args);
  };

  const pendingSnap = fetchSnapshot({ includeAnnotations: true, runGh: runPending });
  assert.deepEqual(pendingSnap.annotations, []);
  assert.equal(calls.some((c) => c.includes("/check-runs")), false);

  const emptyCalls = [];
  const runEmpty = (args) => {
    emptyCalls.push(args.join(" "));
    return makeMockGh({ noChecksExit: true })(args);
  };
  const emptySnap = fetchSnapshot({ includeAnnotations: true, runGh: runEmpty });
  assert.deepEqual(emptySnap.annotations, []);
  assert.equal(emptyCalls.some((c) => c.includes("/check-runs")), false);
});
