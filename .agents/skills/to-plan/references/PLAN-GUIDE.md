# Plan structure and slice rules

Read and follow [voice-product](../../voice-product/SKILL.md),
[CONCISE-PROSE.md](../../shared/CONCISE-PROSE.md), and
[NEWCOMER-NARRATIVE.md](../../shared/NEWCOMER-NARRATIVE.md) across explanatory
prose (Summary, slice outcomes, Notes, and `<details>`), preserving exact
signatures, identifiers, and contract values.

Keep the top of each section decision-first and scannable (deliverable,
blockers, gates, and milestones first); collapse multi-line signature blocks,
acceptance-verification tables, and dense rationale inside `<details>`.

- **Link shared context once:** Never copy `Prerequisites`, `Pull Request
  Delivery`, `Local Running and Integration Tests`, repo rules, or shared
  interfaces into individual slices or GitHub Slice Sub-Issues—link the shared
  `plan.md` section.
- **Point to the spec, don't copy it:** The spec owns behaviour; the plan owns
  which slice delivers it and how that is checked. Name the `Rule` or scenario
  and say "every row", naming individual rows only when slices split an
  outline. Repeat a contract value only where a `Consumes`/`Produces`
  signature needs it.
- **Newcomer clarity:** Spell out lettered IDs or shorthand before first use
  (`Slice 1 (S1)`, `Milestone 1.1 (M1.1)`), or include a compact key once at
  the top. Explain unfamiliar terms on first use.

## Slice design

Cut **thin vertical slices**: each traces through every layer it touches, is
verifiable on its own, and fits in **one small, human-reviewable PR** (aim for
1–3 milestones, <= 6–8 acceptance scenarios/rows, and one primary behavioural
change). Use one flat `#### Milestones` list for single-layer or non-code work,
and expand–contract (add new, migrate callers, remove old) for wide renames.

To keep slices thin without breaking verticality:

- **Walking skeleton first:** For runnable features, open with the thinnest
  end-to-end path plus its minimum local harness, then layer thin increments.
- **Split along natural axes:** Separate greenfield harness/route staging from
  feature logic, core path from adversarial/concurrency/capacity hardening, and
  single-mode or 1:1 behaviour from multi-variant or 1:N rules. If splitting
  would leave an untestable or unsafe half-state, keep the slice whole and
  state why in `Notes`.
- **Fail closed on incomplete paths:** Any slice that stages routes, policies,
  or partial behaviour before activation must deny unimplemented paths by
  default (for example, disabled OPA/policy admission, feature flags, or
  explicit refusals) and prove that denial with a test. Never expose
  half-formed routes or behaviours to end users.
- **Secure before reachable:** When a slice deploys a service or changes who can
  sign in, finish the
  [deployment security checks](../../shared/DEPLOYMENT-SECURITY.md) before the
  step that makes it reachable, and plan the live checks straight after it.

For every slice:

- State `Blocked by` and `Consumes`/`Produces` with exact signatures (inside
  `<details>` when multi-line).
- Key verifiable outcome milestones `M<slice>.<n>` (what is true when done,
  not files touched), linked to spec criteria when present; never renumber
  assigned keys.
- Include an acceptance-verification contract: criterion or milestone, owning
  living feature and `Rule` or scenario names (with outline rows), testing
  boundary, and a runnable verification command that selects those scenarios
  and exercises the promised path (with any required flags, images, or
  fixtures). Include living `.feature` updates and
  missing steps/runner in the slice that implements the behaviour, reading and
  following
  [conventions-acceptance-tests](../../conventions-acceptance-tests/SKILL.md).
  If no feature applies, explain why and name equivalent executable
  assertions (a missing feature or harness is planned work, not an
  exemption). For runnable apps, build/extend the minimum local harness in the
  first slice that needs it rather than deferring integration to the end.
- Pick an outcome diagram via
  [OUTCOME-DIAGRAMS.md](../../shared/OUTCOME-DIAGRAMS.md) when it helps
  reviewers, run [STATE-MODEL.md](../../shared/STATE-MODEL.md) if a slice adds
  3+ interacting states/retries/concurrency without a prior spec check, and
  choose PR shape via
  [PULL-REQUEST-DELIVERY.md](../../shared/PULL-REQUEST-DELIVERY.md) (naming
  slices/milestones, not task numbers).

The plan is complete when every requirement maps to a milestone and an
acceptance check that would fail if the requirement were not met, and shared
names match. Planning records how acceptance will be proved;
execution supplies passing evidence.

## Local running and integration tests

For runnable applications, define one shared section matching the spec's
Testing Seams (or settle the same decisions if no spec exists), reusing
existing project tooling—or record why a local runtime does not apply:

- Run the real application wiring, real storage/cache engines, and production
  outbound clients against local protocol mocks (never mock the behaviour
  under test or fall back to live endpoints; keep any live-service checks
  explicit and separate).
- Name mock contracts/fixtures, conformance checks, configurable endpoints,
  synthetic credentials, and lifecycle commands (start, bounded readiness,
  migrations/seed, reset, test, teardown including failure cleanup), isolating
  test state from developer data. Reuse the repo's native or container runtime
  (Docker or Apple Container, not both by default). Record mock-backed
  evidence as such, not live-service proof, and separate local verification
  from CI coverage when CI runs a narrower or mocked subset.

## Plan template

````markdown
# {Feature} — Plan

- **Status:** Planning
- **Author:** {git config user.name}
- **Created:** {date +%F}
- **Language:** {detected language, or N/A}
- **Spec:** {[spec](./spec.md), or "None — criteria live in the milestones"}

## Summary

{2–3 reader-facing sentences: problem, what changes for whom, why it matters.}

{Optional shared outcome diagram with captioned slice/milestone IDs.}

## Prerequisites

{Services, libraries, tools, or config needed first, or "None".}

## Local Running and Integration Tests

{Shared runtime, dependencies/mocks, contract checks, lifecycle and test
commands; link existing setup, or state why not applicable.}

## Pull Request Delivery

{Mode and layer table, per PULL-REQUEST-DELIVERY.md.}

## Implementation

### Slice 1: {what it delivers end to end}

#### Problem

{1–2 short paragraphs introducing the system/context and concrete example of
what is missing or broken, explaining unfamiliar terms on first use.}

#### Solution

{1–2 short paragraphs on what changes and what stays untouched, plus optional
focused outcome diagram for Slice 1.}

#### Slice 1 Milestones

- [ ] **M1.1**: {checkable outcome} {— [criterion](./spec.md#anchor)}

<details>
<summary>⚙️ <b>Technical details</b></summary>

- **Consumes:** None
- **Produces:** {exact signatures later slices rely on}

```{language}
{key signatures}
```

#### Acceptance Verification

| Criterion | Feature scenarios / assertions | Boundary | Command |
| --- | --- | --- | --- |
| {M1.1 + criterion} | {feature + rule or scenario names, every row} | {boundary} | `{command}` |

</details>

<details>
<summary>📋 <b>Project metadata</b></summary>

- **Gate / needs decision:** {approval or blocker, or omit}
- **Blocked by:** None

</details>

### Slice 2: {what it delivers end to end}

#### Problem / Solution

{1–2 short paragraphs each, plus optional outcome diagram.}

#### Slice 2 Milestones

- [ ] **M2.1**: {checkable outcome} {— [criterion](./spec.md#anchor)}

<details>
<summary>⚙️ <b>Technical details</b></summary>

- **Consumes:** {signatures from Slice 1}
- **Produces:** {exact signatures, or None}

#### Acceptance Verification

| Criterion | Feature scenarios / assertions | Boundary | Command |
| --- | --- | --- | --- |
| {M2.1 + criterion} | {feature + rule or scenario names, every row} | {boundary} | `{command}` |

</details>

<details>
<summary>📋 <b>Project metadata</b></summary>

- **Blocked by:** Slice 1 ({why})

</details>

### Documentation

- [ ] {Living spec `docs/specs/<capability>.feature` to seed or update}
- [ ] {README or `docs/` page whose behaviour or usage changes}

## File Changes

| File | Change |
| --- | --- |
| `{path}` | {what and why} |

## Notes

{Design trade-offs, deferred work, intent-review record, and ADR status.}
````
