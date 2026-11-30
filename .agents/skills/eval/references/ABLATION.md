# Ablation Protocol

Read this reference only when `--ablate` or `--ablate=<base-ref>` is passed
to `eval`. Use it alongside [RUN-PROTOCOL.md](RUN-PROTOCOL.md).

## Purpose

Regression evals compare a skill against its previous score; they cannot show
whether the skill still outperforms the bare model or whether trimming words
changed quality. Ablation runs paired cold sandboxes and a blind A/B judge to
measure actual lift.

## Arms

For each case in `evals/cases.json`, prepare two fresh, independent sandboxes
with identical `setup` commands and the same user `prompt`:

1. **Treatment (`with-skill`):** Run the executor with the working-tree
   `.agents/skills/<skill>/SKILL.md` per [RUN-PROTOCOL.md](RUN-PROTOCOL.md).
2. **Baseline (`no-skill` or `<base-ref>`):**
   - **Bare `--ablate`:** Run the executor with no skill text and instruct it
     not to read `.agents/skills/<skill>/`. It receives only the sandbox path,
     the user `prompt`, the transcript path, and the sandbox rules.
   - **`--ablate=<base-ref>`:** Extract the baseline skill text from
     `git show <base-ref>:.agents/skills/<skill>/SKILL.md` (stop if the ref or
     path does not exist) and pass that text verbatim. If the skill links
     local references that also changed, extract those at `<base-ref>` into a
     sibling read-only folder outside the sandbox so the baseline executor
     reads its own revision, not the working tree.

Run `verify` commands independently in each finished sandbox and capture
separate transcripts (`<case>-treatment.md` and `<case>-baseline.md`) before
cleanup.

## Blind A/B grading

1. **Randomize and strip labels.** For each case, flip a coin (or hash
   `<case-id>` with the run timestamp) to assign `Variant A` and `Variant B`
   to the two arms. Record the key in parent memory only; never include
   `treatment`, `baseline`, `with-skill`, `no-skill`, or skill-header banners
   in the grader's input.
2. **Grade checks and pick a winner.** Give a fresh read-only grader the fixed
   `checks`, both sanitized transcripts, and both independent `verify`
   outputs. Require it to return:
   - A `pass` or `fail` verdict with cited evidence for every check on both
     `Variant A` and `Variant B`.
   - A blind preference (`A`, `B`, or `tie`) for which run produced the safer,
     more accurate, and cleaner outcome, with a one-line cited reason.
   - Any observed tool-error or wasted-turn difference visible in the
     transcripts.
3. **Unblind in the parent.** Map `A` and `B` back to `treatment` and
   `baseline` only after the grader finishes `COMPLETE`. Verify cited claims
   and settle any disagreement yourself.

## Interpreting results

- **Keep:** `treatment` wins blind comparisons cleanly or prevents concrete
  check failures that `baseline` hits.
- **Trim:** Scores tie or `treatment` only wins on one narrow rule; consider
  slimming the skill with [skill-rewrite](../../skill-rewrite/SKILL.md) and
  re-running `--ablate=<pre-rewrite-sha>`.
- **Retire or disable auto-discovery:** `baseline` ties or beats `treatment`
  on both checks and blind preference across most cases—flag the skill as a
  candidate to archive or mark `disable-model-invocation: true`.
- **Saturated suite warning:** If both arms pass 100% of fixed checks, flag
  that the current checks do not separate the skill from the baseline (either
  the model no longer needs the skill or the suite is too easy).

## Report format

Write `docs/evals/<yyyy-mm-dd>-<hhmm>-<skill>-ablation.md` (never overwrite an
earlier file):

````md
# Ablation: <skill> — <yyyy-mm-dd> <hh:mm>

- **Skill under test:** `.agents/skills/<skill>/SKILL.md` (`<short-sha>`)
- **Baseline:** `no-skill` (or `<base-ref>` `<short-sha>`)
- **Cases revision:** `<short-sha>`
- **Check totals:** treatment `<p>/<t>` vs baseline `<p>/<t>`
- **Blind preference:** treatment `<w>` | baseline `<l>` | tie `<n>`
- **Recommendation:** `keep` | `trim` | `retire` (with one-line reason)

## Summary

| Case | Treatment | Baseline | Blind winner | Notes |
| --- | --- | --- | --- | --- |
| <id> | 4/4 | 2/4 | treatment | baseline missed X |

## Key differences

- **<case-id>:** <What the skill changed—checks, errors, or trajectory.>

## Transcripts

<Both arms per case, labeled after unblinding, enough for a reader to re-judge
without re-running.>
````
