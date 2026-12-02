# Verdicts and report

## Verdicts

Choose by evidence; use no score or impact matrix. Keep the colored marker
beside each verdict:

- 🟢 **PROCEED:** no concrete, practical failure path activated by committing
  or merging this change in the inspected scope; not a guarantee of no risk.
- 🟡 **HOLD:** committing or merging activates a practical, material risk that
  needs mitigation or an explicit decision, and holding this change prevents
  or defers the harm.
- 🔴 **STOP:** evidence establishes a severe, practical, release-blocking
  consequence activated by this change with no effective safeguard; recommend
  against commit/merge until fixed.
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
traffic). Keep the causal path, preconditions, `path:line` evidence,
uncertainty, and mitigation. Lead with the worst outcome; add another only if
independently material. Don't pad `PROCEED` with generic risks.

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
headings to the report. Include the `**Model:**` / `**Elapsed:**` footer in
chat; omit it from approved PR comments.

**HOLD or STOP**

````markdown
🟡 **HOLD** — <recommendation and scope reviewed>

<One short paragraph: what triggers the failure, why that trigger is
practical in the real operating environment, and what happens. Cite the
evidence as `path:line` and name the source of any quoted figures.>

**Blast radius and rollback:** <Who or what is likely affected, and what
would widen the impact if material. One-way door, two-way door, or
unknown: what rollback restores and what it can't undo.>

**Before commit or merge:** <Smallest useful mitigation or check.>

**Model:** `<model ID>` (<effort> effort) · **Elapsed:** <measured time>
````

A two-way door can still warrant STOP if the impact before rollback is
unacceptable.

**PROCEED**

````markdown
🟢 **PROCEED** — <scope reviewed>

<One sentence on what keeps the worst credible outcome from happening,
with a `path:line` citation.>

🔵 **NOTE:** <Optional—include only for an evidenced risk that does not
activate on this merge, such as an off-by-default setting or an
already-deployed bug. Omit otherwise.>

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
