# Verdicts and report

## Verdicts

Choose by evidence; use no score or impact matrix. Keep the colored marker
beside each verdict:

- 🟢 **PROCEED:** no practical failure activated by committing or merging this
  change in the inspected scope, and applicable spec, acceptance-test, and CI
  gates pass; not a guarantee of no risk.
- 🟡 **HOLD:** committing or merging activates a practical, material risk that
  needs mitigation or an explicit decision, fails a required spec or
  acceptance-test gate (missing required spec, updated spec with no validating
  acceptance tests, or a spec-audit correctness/readability defect), or has
  failing/blocked CI, and holding prevents or defers the harm.
- 🔴 **STOP:** evidence establishes a severe, practical, release-blocking
  runtime, data, security, or deploy consequence activated by this change with
  no effective safeguard; recommend against commit/merge until fixed. Never
  use `STOP` solely for missing acceptance tests.
- ⚪ **UNKNOWN:** the target, source, or a decisive precondition couldn't be
  assessed reliably. Name missing access/evidence; claim neither safe nor
  unsafe.

## Report

Make the output fast to scan for both humans and agents. Before drafting, read
and follow [voice-product](../../voice-product/SKILL.md) for plain wording,
[voice-adhd](../../voice-adhd/SKILL.md) for answer-first structure and short
flat bullets, and [NEWCOMER-NARRATIVE.md](../../shared/NEWCOMER-NARRATIVE.md)
for newcomer context (skip its `Problem`/`Solution` headings and diagram).

- **Open with newcomer context:** Right under the verdict, state the scope and
  explain what the change does in one or two plain sentences so a reader who
  hasn't opened the PR understands the system and behaviour involved.
- **No walls of text:** Use the `###` headings and labelled bullets below.
  Keep each bullet to one or two short sentences. Never pack multiple findings,
  semicolon-chained clauses, or long lists of inline file paths into one dense
  paragraph.
- **Separate prose from citations:** Explain the trigger, behaviour, and
  consequence in plain English, then put exact `path:line` citations (and the
  source of any quoted numbers) in each finding's `**Evidence:**` bullet.
- **Link or gloss unfamiliar terms once:** Check `GLOSSARY.md` (or
  `CONTEXT.md`) and follow
  [NEWCOMER-NARRATIVE.md](../../shared/NEWCOMER-NARRATIVE.md#narrative-craft)'s
  link-or-gloss rule. Name the concrete actor and environment (for example,
  "another user logged into the same host," not "an unauthenticated caller").
- **Explain reversibility plainly:** In `**Impact & rollback:**`, state
  reversibility in plain words—`Reversible (two-way door)`, `Hard to undo
  (one-way door)`, or `Reversibility unknown`—then say who or what is affected
  and what rollback restores or cannot undo.
- **Run the newcomer check before replying:** Verify a reader without repo
  memory can tell what the PR changes, what could go wrong, how hard it is to
  undo, and what to do next.

```txt
BAD:  Contributor-controlled test code could expose credentials.
GOOD: If we run the PR's test without isolation, its code runs on the test
      machine. It could read credentials there or change files that account
      can reach. Run only in an isolated environment without credentials;
      otherwise, skip it.
```

List every confirmed material finding worst-first (up to five). Don't pad
`PROCEED` with generic risks. Omit `### Verification & specs` in subagent
mode when those checks are skipped.

For Model, report the exact session model ID and effort from
`$CLAUDE_EFFORT` (Claude Code) or `$PI_REASONING_LEVEL` (Pi), else
`effort unknown`. Report measured elapsed time, not an estimate. Include the
`🤖 **Model:**` / `**Elapsed:**` footer in chat; omit it from approved PR
comments.

**HOLD or STOP**

````markdown
🟡 **HOLD** — <plain-English verdict and main reason>

- **Scope:** <PR, branch, commit, or pending local changes and base>
- **What this changes:** <1–2 plain sentences on the system and behaviour
  changed, naming whether production code, manifests, or policies are touched.>

### 1. <Short risk title>

- **What happens:** <1–2 plain sentences: what triggers the failure, why it is
  practical in the real environment, and what goes wrong.>
- **Impact & rollback:** <Reversible (two-way door) | Hard to undo (one-way
  door) | Reversibility unknown> — <who or what is affected, and what rollback
  restores or cannot undo.>
- **Before commit or merge:** <Smallest concrete mitigation, check, or explicit
  decision.>
- **Evidence:** `path/to/file.ext:line` <and source of any quoted numbers>

### Verification & specs

- **CI:** <Pass/fail/pending summary for PRs, or "Local target (no PR CI)">
- **Specs:** <Living spec and delta status, or "Exempt (non-behavioural)">
- **Acceptance tests:** <Wired and running, or ⚠️ missing-validation warning>

### Not checked

- <Brief list of skipped areas, e.g. code style, design, maintainability,
  unrun tests.>

🤖 **Model:** `<model ID>` (<effort> effort) · **Elapsed:** <measured time>
````

Add `### 2.`, `### 3.`, etc. (up to five) for additional independent material
risks; omit the number prefix when there is only one finding. A two-way door
can still warrant `STOP` if the impact before rollback is unacceptable.

**PROCEED**

````markdown
🟢 **PROCEED** — <plain-English verdict>

- **Scope:** <PR, branch, commit, or pending local changes and base>
- **What this changes:** <1–2 plain sentences on the system and behaviour
  changed.>
- **Why it looks safe:** <1–2 plain sentences on what keeps the worst credible
  outcome from happening.>
- **Evidence:** `path/to/file.ext:line`

### Verification & specs

- **CI:** <Pass summary for PRs, or "Local target (no PR CI)">
- **Specs:** <Spec gate result>
- **Acceptance tests:** <Acceptance-test status>

🔵 **NOTE:** <Optional—include only for an evidenced non-activating risk
(such as an off-by-default setting or already-deployed bug), a missing spec on
a behavioural change in a repo without `docs/specs/`, or editorial clarity
findings from `spec-rewrite --audit-only`. Omit otherwise.>

### Not checked

- <Brief list of skipped areas, e.g. code style, design, maintainability,
  unrun tests.>

🤖 **Model:** `<model ID>` (<effort> effort) · **Elapsed:** <measured time>
````

**UNKNOWN**

````markdown
⚪ **UNKNOWN** — <plain-English statement of what couldn't be assessed>

- **Scope:** <target requested>
- **Needed:** <The input, access, or evidence that would unblock the review.>

🤖 **Model:** `<model ID>` (<effort> effort) · **Elapsed:** <measured time>
````

For any verdict, add a separate `**Not confirmed:**` bullet before the footer
only if a gap could change the decision and isn't already stated.

Every posted `is-it-safe` PR comment—including revised verdicts or follow-up
drafts—must start with this exact attribution (explicitly overriding general
no-AI-attribution rules), followed by the matching report format above without
the `🤖 **Model:**` / `**Elapsed:**` footer:

```txt
🤖 This review was written by an LLM agent (`<model ID>`, <effort> effort).
```
