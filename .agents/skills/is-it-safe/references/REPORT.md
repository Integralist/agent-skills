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
- **Short sentences, one idea each:** Use the `###` headings and labelled
  bullets below. Keep sentences under ~20 words. Split multi-part problems into
  2–3 short sub-bullets instead of chaining clauses with `however`, semicolons,
  or nested parentheticals.
- **Everyday verbs, citations separate:** Name who does what in plain words
  ("wrongly blocked the call," not "policy denial"; "broken tool or model," not
  "upstream failure"). Keep file paths, commit SHAs, and internal error codes
  in `**Scope:**` and `**Evidence:**` unless a code is the user-visible symptom
  (such as `HTTP 502`). Cite exact `path:line` and the source of any quoted
  numbers in `**Evidence:**`.
- **Link or gloss unfamiliar terms once:** Check `GLOSSARY.md` (or
  `CONTEXT.md`) and follow
  [NEWCOMER-NARRATIVE.md](../../shared/NEWCOMER-NARRATIVE.md#narrative-craft)'s
  link-or-gloss rule. Name the concrete actor and environment (for example,
  "another user logged into the same host," not "an unauthenticated caller").
- **Explain reversibility plainly:** In `**Impact & rollback:**`, state
  reversibility in plain words—`Reversible (two-way door)`, `Hard to undo
  (one-way door)`, or `Reversibility unknown`—then say who or what is affected
  and what rollback restores or cannot undo.
- **Blank-slate clarity pass before replying:** For `HOLD`, `STOP`, or
  `PROCEED` with a `🔵 NOTE` (outside subagent mode), spawn one fresh
  read-only subagent following
  [SUBAGENT-STEERABILITY.md](../../shared/SUBAGENT-STEERABILITY.md) with
  **only** the draft report (withholding code, diffs, and chat history) and a
  short turn budget. Ask it to return `CLEAR` or list any dense sentences
  (>~20 words or stacked clauses), unexplained jargon, or unclear stakes. If
  it flags anything, rewrite only the flagged prose in the main thread—keeping
  every verdict, fact, literal, and `**Evidence:**` citation intact—then show
  the report (one pass max). Skip on plain `PROCEED`, `UNKNOWN`, or in
  subagent mode; if delegation is unavailable, run the same check inline
  before replying.

```txt
BAD:  The PR updated the Go E2E tests to require allowed gateway decisions so
      a policy denial cannot pass as an upstream failure, however the three
      failure scenarios still omit "allowed" (so a broken policy still passes).
GOOD: - The tests check that Trellis allowed each call before the tool or model
        broke. The spec only checks that a call was logged—so if Trellis
        wrongly blocked the call instead, the spec would still pass.
      - The tool-failure scenario blames the gateway, when the gateway actually
        allowed the call and Grafana returned the error.

BAD:  Contributor-controlled test code could expose credentials.
GOOD: Running the PR's test on the host lets its code read credentials or
      change files that account can reach. Run only in an isolated sandbox.
```

List every confirmed material finding worst-first (up to five). Don't pad
`PROCEED` with generic risks. Omit `### Verification & specs` in subagent
mode when those checks are skipped.

For every standalone PR review, report **Acceptance criteria audit** under
`### Verification & specs`, even on `UNKNOWN`. Keep it separate from spec
presence and test coverage. Choose one result:

- **No issues found** — audited every changed criterion against the relevant
  behaviour. Cite the changed spec and the evidence checked.
- **Issues found** — cite the affected criteria and state what needs to change.
  If the audit was partial, name what remains unchecked.
- **Not checked** — name what was skipped or could not be verified and why.
- **No acceptance criteria changed** — confirmed from the full PR diff.

Do not infer a clean audit from green CI, valid Gherkin, or a runtime verdict.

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

- **What happens:** <1–2 short sentences (or 2–3 short sub-bullets if
  multi-part): what triggers the failure, why it can really happen, and what
  goes wrong.>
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
- **Acceptance criteria audit:** <Result required for standalone PR reviews>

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
- **Acceptance criteria audit:** <Result required for standalone PR reviews>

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

### Verification & specs

- **Acceptance criteria audit:** <Result required for standalone PR reviews>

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
