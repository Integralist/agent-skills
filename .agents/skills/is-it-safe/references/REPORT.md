# Verdicts and report

## Verdicts

Choose by evidence; use no score or impact matrix. Keep the colored marker
beside each verdict:

- 🟢 **PROCEED:** no practical failure activated by committing or merging this
  change in the inspected scope, and applicable spec, acceptance-test, and CI
  gates pass; not a guarantee of no risk.
- 🟡 **HOLD:** committing or merging activates a practical, material risk that
  needs mitigation or an explicit decision, fails a required spec or
  acceptance-test gate (missing required spec, or updated spec with no
  validating acceptance tests), or has failing/blocked CI, and holding prevents
  or defers the harm.
- 🔴 **STOP:** evidence establishes a severe, practical, release-blocking
  runtime, data, security, or deploy consequence activated by this change with
  no effective safeguard; recommend against commit/merge until fixed. Never
  use `STOP` solely for missing acceptance tests.
- ⚪ **UNKNOWN:** the target, source, or a decisive precondition couldn't be
  assessed reliably. Name missing access/evidence; claim neither safe nor
  unsafe.

## Report

Keep it short. Read and follow [voice-product](../../voice-product/SKILL.md):
plain language for a human who may act. Check `GLOSSARY.md` (or `CONTEXT.md`)
and link or gloss unfamiliar components and actors on first mention using
[NEWCOMER-NARRATIVE.md](../../shared/NEWCOMER-NARRATIVE.md#narrative-craft)'s
link-or-gloss rule (skip its `Problem`/`Solution` sections and diagram). Name
the concrete actor and environment (for example, "another user logged into the
same host," not "an unauthenticated caller"), and attribute quoted numbers or
timings to their exact source (such as the PR's local benchmark vs production
traffic). Keep each causal path, preconditions, `path:line` evidence,
uncertainty, and mitigation. List every confirmed material finding worst-first
(up to five). Don't pad `PROCEED` with generic risks.

```txt
BAD:  Contributor-controlled test code could expose credentials.
GOOD: If we run the PR's test without isolation, its code runs on the test
      machine. It could read credentials there or change files that account
      can reach. Run only in an isolated environment without credentials;
      otherwise, skip it.
```

For Model, report the exact session model ID and effort from
`$CLAUDE_EFFORT` (Claude Code) or `$PI_REASONING_LEVEL` (Pi), else
`effort unknown`. Report measured elapsed time, not an estimate.

Lead with the verdict and scope. Use the matching format without adding
headings to the report. Omit `**Verification & specs:**` in subagent mode when
those checks are skipped. Include the `**Model:**` / `**Elapsed:**` footer in
chat; omit it from approved PR comments.

**HOLD or STOP**

````markdown
🟡 **HOLD** — <recommendation and scope reviewed>

1. **<Worst risk title>** (<one-way door | two-way door | door unknown>):
   <What triggers the failure, why it is practical in the real environment,
   and what happens, with `path:line` citations and source of any figures.
   State blast radius, what rollback restores or can't undo, and the smallest
   mitigation or check.>
2. **<Next independent material risk, if any>** (<door type>): <Same concise
   shape; omit numbering if only one finding.>

**Verification & specs:** <CI status (for PRs); spec gate result; acceptance
tests wired or missing-validation warning.>

**Not checked:** <Brief reminder of skipped areas, e.g. code style, design,
maintainability, unrun tests.>

**Model:** `<model ID>` (<effort> effort) · **Elapsed:** <measured time>
````

A two-way door can still warrant STOP if the impact before rollback is
unacceptable.

**PROCEED**

````markdown
🟢 **PROCEED** — <scope reviewed>

<One sentence on what keeps the worst credible outcome from happening,
with a `path:line` citation.>

**Verification & specs:** <CI status (for PRs); spec gate result; acceptance
tests status.>

🔵 **NOTE:** <Optional—include only for an evidenced non-activating risk
(such as an off-by-default setting or already-deployed bug) or a missing spec
on a behavioural change in a repo without `docs/specs/`. Omit otherwise.>

**Not checked:** <Brief reminder of skipped areas, e.g. code style, design,
maintainability, unrun tests.>

**Model:** `<model ID>` (<effort> effort) · **Elapsed:** <measured time>
````

**UNKNOWN**

````markdown
⚪ **UNKNOWN** — <scope reviewed and what couldn't be assessed>

**Needed:** <The input, access, or evidence that would unblock the review.>

**Model:** `<model ID>` (<effort> effort) · **Elapsed:** <measured time>
````

For any verdict, add a separate **Not confirmed:** line before the footer only
if the gap could change the decision and isn't already stated.

Every posted `is-it-safe` PR comment—including revised verdicts or follow-up
drafts—must start with this exact attribution (explicitly overriding general
no-AI-attribution rules), followed by the matching report format above without
the `**Model:**` / `**Elapsed:**` footer:

```txt
🤖 This review was written by an LLM agent (`<model ID>`, <effort> effort).
```
