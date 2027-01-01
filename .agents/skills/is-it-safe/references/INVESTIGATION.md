# Investigation guide

## Resolve the exact change

- **No argument:** inspect the current branch and worktree against upstream:
  unpushed commits, staged/unstaged tracked changes, and untracked
  non-ignored files. Keep committed and worktree changes distinct. On the
  default branch compare local `HEAD` with its remote-tracking upstream (for
  example `main` with `origin/main`), never with itself. With no upstream,
  use an identifiable, sound remote default-branch ref. Use local refs and say
  if the remote-tracking ref may be stale. If nothing is pending, ask for a
  commit, range, or PR; never assume the latest commit.
- **PR URL or number:** inspect the PR diff, not the checkout:
  `gh pr view "$PR" --json number,title,body,state,baseRefName,headRefName,baseRefOid,headRefOid,url`,
  `gh pr diff "$PR"`, and `gh pr checks "$PR"` (unless in subagent mode). Use
  `gh api` only for missing data and check endpoint semantics: a 404 from a
  branch-protection endpoint may mean the branch isn't protected. Encode
  slash-containing branch names used as one REST path parameter, or list and
  filter exact names; prefer PR head metadata over assuming a branch exists.
  In jq, use `contains("text")` for substring checks (`"\\."` is an invalid
  string escape). A failed request or jq expression is a failed query, not
  evidence. Fix it if material; if the PR still cannot be read, return
  `UNKNOWN` and name the missing access.
- **Commit, range, or base ref:** review exactly that target; don't add
  worktree changes to an explicit range. For a base ref compare it with
  `HEAD` plus worktree changes, naming each scope.

Done when the exact diff and baseline are identified, or the report says why
they couldn't be.

## Acceptance review

Review all changed criteria and find unchanged ones governing the affected
behaviour in living specs, project specs, linked issues and the PR description.
Compare removed or weakened criteria with the base and documented intent.

For each applicable criterion, compare the expected outcome with what the
reviewed revision does. Trace the implementation and inspect the tests. Cite
the criterion and evidence. Distinguish a specified trade-off from a mismatch.
Check prose directly. For Gherkin, audit both correctness and newcomer clarity
using the reviewed revision (the base for removals), not just the PR diff.

A behavioural mismatch, contradictory or untestable criterion, or ambiguity
that prevents verification warrants at least `HOLD`. Editorial issues alone
are a note. If required evidence or an audit is unavailable, report the gap
and use `UNKNOWN` unless a confirmed issue already warrants `HOLD` or `STOP`.
Distinguish confirmed absence (apply the spec gate) from inaccessible
evidence (`UNKNOWN` unless another finding already blocks the change).

## Four safety lenses

Scan the full diff and intent against all four lenses as triage prompts, not a
padded report matrix. In subagent mode (such as inside `code-review`), skip
lens 3's spec/acceptance-test and PR CI checks when the caller owns them.

1. **Runtime and data risk:** Data loss or corruption, unauthorized access or
   secret disclosure, broad availability or performance failure, broken API,
   wire, or config compatibility, or irreversible external effects.
2. **Deploy and rollout safety:** Mixed-version compatibility during rolling
   deploys or rollback (schema migrations, cache entries, wire payloads),
   missing runtime wiring (new env vars, secrets, feature flags, IAM or config
   keys, unsafe zero-values), and blast-radius controls (timeouts, retries,
   kill switches, rollback limits).
3. **Specs, tests, and CI evidence:**
   - **Acceptance criteria (required):** A spec states what should happen.
     For every observable behaviour the diff adds, changes or removes, find
     the covering criteria in a living or project spec. If any behaviour is
     missing from the spec, return at least `HOLD`, even in a repository
     without a specs directory. Tests and PR summaries cannot replace a spec.
     A fix that restores already specified behaviour needs no spec edit.
     Non-behavioural changes are exempt from this requirement.
   - **Acceptance tests (non-blocking):** Tests check what actually happens.
     For each applicable criterion, check for a test that exercises it.
     Missing, skipped, undefined or pending tests are a 🔵 **NOTE**. Missing
     coverage alone never blocks the change or prevents the spec audit.
     Assess failing CI and weakened tests separately.
   - **CI and test honesty:** For PRs, check `gh pr checks` for failing,
     pending, or newly skipped checks. Flag deleted or disabled tests,
     weakened assertions, or tests that mock out the changed behaviour.
4. **Scope and trust-boundary hygiene:** Flag unexpected high-blast-radius
   files (`.github/workflows/`, auth/middleware, Terraform/Helm/Docker/infra,
   lockfiles, dependency upgrades, build scripts) and material behaviour
   changes contradicting or absent from the PR title and body. Check repo
   instructions and local policy files (when present) for declared critical
   paths, system invariants, or break-glass overrides. When the change deploys
   a service, makes one reachable, or changes who can sign in, run
   [the deployment security checks](../../shared/DEPLOYMENT-SECURITY.md#checks).

## Trace and disprove

Read the diff, intent, and touched files. List every distinct, independent
material risk across the four lenses rather than cataloguing file-by-file.
Scale to the diff, batch independent reads, and reuse evidence. Follow callers,
consumers, invariants, configuration, and deploy/rollback paths only where they
could change the verdict.

Trace up to five independent material candidates worst-first as **trigger →
changed behaviour → affected system/users → consequence**, with evidenced
preconditions, blast radius, and safeguards or recovery limits. Drop
unreachable speculation or name the unresolved condition.

Refute each candidate by checking callers, validation, feature gates, tests,
and safeguards. If a candidate is refuted, move on to the remaining candidates
instead of stopping early. Before treating any runtime or deploy path as
merge-blocking, test two gates:

- **Activation:** Does committing or merging *this* change actually enable or
  widen the failure path? If it stays behind an off-by-default setting with no
  deployment change, is not built or wired into a deployed artifact, or is
  already live on the target host (so holding the PR neither prevents nor
  undoes the harm), record it as a `🔵 **NOTE:**` on `PROCEED` instead of
  blocking the merge. For a live security exposure, also follow
  [the urgent path](../../shared/DEPLOYMENT-SECURITY.md#if-a-live-service-already-fails);
  keep its details out of any PR comment.
- **Practicality:** Is the trigger realistic in the target's actual operating
  environment—normal use or a plausible operational fault—rather than a
  contrived sequence, a low-impact local-dev quirk, or an assumed threat model
  not evidenced in the repo (such as shared multi-user hosts for a single-user
  laptop tool)? An unverified precondition is an explicit unknown, not proof
  of a `HOLD`.

Run a targeted test only if it answers a material question and runner
configuration or authoritative docs confirm a disposable sandbox with no host
files outside the checkout, host credentials, or production access. Otherwise
skip it and say why.

For a blocking candidate depending on cross-module callers or safeguards, use
at most one independent read-only subagent to refute that path—unless already
running inside a subagent, in which case never spawn a nested subagent and
disprove the path inline instead. Follow
[SUBAGENT-STEERABILITY.md](../../shared/SUBAGENT-STEERABILITY.md). Provide the
resolved revision/diff, candidate chain, scoped paths, and known evidence.
Grant only verified read-only tools (no tests, edits, or remote writes) and a
40-turn budget. Require COMPLETE/INCOMPLETE, inspected paths, cited safeguards
and counterevidence, and unknowns. Verify decisive evidence yourself and keep
the verdict in the main thread. If delegation is unavailable, say so and
disprove it yourself.

Cite `path/to/file.ext:line`; separate facts from assumptions and name
unknowns rather than guessing. Stop once all material candidates (up to five)
are confirmed or refuted, verification and spec gates are checked, and
decision-relevant unknowns are explicit.
