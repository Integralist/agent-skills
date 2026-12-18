---
name: spec-rewrite
description: >-
  Audit and iteratively rewrite Gherkin acceptance criteria (.feature files,
  scenarios, or spec.md Gherkin blocks) for newcomer context, plain English,
  and concision without changing required behaviour. Use when asked to rewrite,
  clarify, polish, or audit acceptance criteria, a feature file, or Gherkin
  scenarios.
argument-hint: "[--source=<path|#number|url>] [--scenario=<name>] [--audit-only] [steering]"
metadata:
  model-tier: complex
---

Improve background context, plain-English clarity, and concision in Gherkin
acceptance criteria through a bounded back-and-forth between the main agent and
a blank-slate newcomer subagent. Preserve exact behaviour and contract
literals. Wording-only edits to `docs/specs/` are editorial under
[spec-delta](../spec-delta/SKILL.md); if a requested change alters required
behaviour, stop and follow that skill instead. When a living `.feature` file
drives executable acceptance tests (such as Godog), changing step text also
requires updating bound step-definition patterns so scenarios stay wired and
passing.

**Source and mode.** Use `--source=<path|#number|url>` to name a local
`.feature` or `spec.md` file, a GitHub issue (`#<number>` or URL holding a
`spec.md` Root Issue Artifact), or a GitHub PR (`#<number>` or URL whose diff
touches `.feature` or `spec.md` Gherkin). Ask if no source is clear from the
prompt or session. Infer GitHub handling from a URL, `#<number>`, or an active
GitHub-tracked project in this session (use `gh` to distinguish an issue from a
PR when given `#<number>`): for a GitHub issue, read and follow
[GITHUB-ISSUES.md](../shared/GITHUB-ISSUES.md) to inspect and update the
`spec.md` Root Issue Artifact; for a GitHub PR, inspect its changed Gherkin via
`gh` and edit files locally only when the current checkout matches the PR
branch, otherwise propose rewrites without touching an unrelated checkout. Pass
`--scenario=<name>` to restrict edits to one `Scenario`, `Scenario Outline`, or
`Rule`. Pass `--audit-only` to run the newcomer, correctness, and
code-alignment audits and report findings without proposing a rewrite.

## Workflow

1. **Load full context.** Read the source Gherkin (or named scenario), root
   `GLOSSARY.md` (or legacy `CONTEXT.md`),
   [SPEC-FORMAT.md](../shared/SPEC-FORMAT.md),
   [voice-product](../voice-product/SKILL.md), and
   [CONCISE-PROSE.md](../shared/CONCISE-PROSE.md). For living `.feature` files,
   locate any bound step definitions (such as Godog initializers and step
   patterns) so you know which bindings will break if step text changes, and
   note whether executable acceptance tests cover the scenarios.
2. **Run newcomer and correctness audits.** Following
   [SUBAGENT-STEERABILITY.md](../shared/SUBAGENT-STEERABILITY.md), spawn a
   fresh subagent with **no repo-reading or search tools** when the harness
   allows—otherwise explicitly forbid reading or searching outside the
   prompt—and paste inline **only** the source Gherkin text, root
   `GLOSSARY.md` or `CONTEXT.md` (if present), and the checklist from
   [SPEC-FORMAT.md#newcomer-check](../shared/SPEC-FORMAT.md#newcomer-check).
   **Withhold** source code, diffs, step definitions, and chat history so it
   reads without repo memory. Ask it to return `COMPLETE`/`INCOMPLETE`, a
   1–2 sentence paraphrase of each `Feature:` and `Rule:` (who uses it, what
   guarantee holds, and what risk it prevents), and concrete findings against
   the checklist. Compare its paraphrase against your full context (code, ADRs,
   sibling living specs, and step definitions) and treat any misunderstanding
   as a clarity finding, while also running
   [the correctness check](../shared/SPEC-FORMAT.md#correctness-check) in a
   separate section from editorial clarity findings.
3. **Validate living specs against code.** For living `.feature` files (and
   `Baseline` snapshots of existing behaviour; skip unbuilt proposed scenarios
   in `spec.md`), check any `Rule:` or `Scenario:` that lacks passing
   executable acceptance-test coverage (or relies on mocked/weak assertions)
   against the production code. Trace the implementing code path and classify
   each checked scenario as **Matches code** (citing `path:line` evidence for
   conditions, literals, and outcomes), **Drifted** (citing where code
   contradicts the spec), or **Unverifiable from code alone** (runtime config
   or external system behaviour—record as a verification gap). Keep production
   code edits out of scope. If `--audit-only` was passed or no clarity,
   correctness, or drift issues exist, report all sections and stop. If a
   scenario has a correctness or drift finding in rewrite mode, pause and ask
   the user whether to polish its wording as-is, fix the code separately, or
   stop and read and follow [spec-delta](../spec-delta/SKILL.md) to update the
   behaviour first.
4. **Rewrite while preserving the contract.** Using your full context, revise
   only what fixes verified findings: orient newcomers in `Feature:` and
   `Rule:` descriptions (including why the boundary exists and any enduring
   non-goals), replace unexplained jargon with plain English or glossary terms,
   align actor names and `Examples:` tables, tighten verbose steps, and keep
   exact contract literals (statuses, error codes, field names, timing) and
   behaviour intact. List recurring cross-spec domain terms missing from or
   unclear in `GLOSSARY.md` under **Suggested `GLOSSARY.md` additions** instead
   of repeating definitions across `.feature` files. If step text changes in a
   living `.feature` file with bound acceptance tests (such as Godog), prepare
   the matching step-definition pattern updates following
   [conventions-acceptance-tests](../conventions-acceptance-tests/SKILL.md) so
   the suite stays green (or keep step text bound when only improving
   `Feature:`/`Rule:` context).
5. **Re-check with a fresh blank-slate pass.** Send the revised Gherkin (again
   pasted inline with the same strict isolation, and without code, diffs, or
   your reasoning) to a fresh newcomer subagent for another paraphrase-back and
   checklist audit to confirm every finding is closed and no new jargon
   appeared. Cap the audit-rewrite loop at 2 rounds; if a tension remains after
   round 2, stop and surface the trade-off to the user.
6. **Approve, apply, and verify.** Show the Gherkin diff together with every
   matching step-definition update (or list required Godog/runner updates
   explicitly if proposing rewrites against a remote PR without local edits)
   and any suggested `GLOSSARY.md` additions, and confirm the edit stays
   editorial under `spec-delta`. Wait for explicit approval before writing
   local files or updating a GitHub Issue Artifact.
   After applying local edits, run the project's spec and acceptance test
   targets (such as `make check-specs` and the Godog/acceptance suite) to
   confirm no undefined or failing steps remain, and report any missing
   executable acceptance coverage or unrun checks as verification gaps.
