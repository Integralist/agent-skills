# Spec Format

Write proposed behaviour in a project spec (`projects/<slug>/spec.md`) and
current behaviour in a living spec (`docs/specs/<capability>.feature`).
Scenarios move between them without changing their meaning.

## Scenarios

Use fenced `gherkin` in project Markdown and raw Gherkin in living `.feature`
files. Each scenario tests a system boundary (API, CLI, handler); unit behaviour
belongs in ordinary tests. For non-code work, name the command output or file
state that proves the behaviour. Write natural-language titles, descriptions,
and steps in [voice-product](../voice-product/SKILL.md) following
[CONCISE-PROSE.md](CONCISE-PROSE.md).

- **Declarative, not imperative.** Say what behaviour holds, not the clicks or
  calls that reach it.
- **One behaviour per scenario.** If it needs "and then also", split it.
- **Concrete, observable, and falsifiable.** Name exact values, state changes,
  or refusals—never vague phrases like "works correctly"—so a broken
  implementation cannot still satisfy the `Then` steps (see
  [Correctness check](#correctness-check)).
- **Plain English and glossary discipline.** Use descriptive titles; add
  scenario IDs only when an external reference requires them. Name the actor,
  action, and observable result; describe components by the role they play.
  Check root `GLOSSARY.md` (or legacy `CONTEXT.md`) and use canonical terms.
  Avoid unexplained acronyms and internal jargon; when a domain or system term
  is needed, gloss its role once in the `Feature:` or `Rule:` description. Keep
  exact contract literals (HTTP statuses, error codes, field names, headers)
  verbatim in quotes or values while keeping surrounding wording plain. Keep
  fixtures out of user goals unless the goal is testing or operation.
- **Concise steps.** Cut filler, restatements of the parent `Rule:`, and setup
  clutter that belongs in `Background` or step helpers.
- **System behaviour, not test-harness behaviour.** Acceptance scenarios state
  system requirements, not that a test stack starts or resets. Put testing
  boundaries and stand-ins in Testing Seams, executable setup in the plan,
  and deployment exclusions in Out of Scope. Name an environment in the
  accepted outcome only when the requirement itself changes by environment.
- **Rule scope.** Each `Rule` groups one behaviour; every child scenario tests it.
  Keep `Rule:` descriptions to the general guarantee; put example-specific
  choreography or fixed call counts only in the scenario that defines that
  sequence. Put setup in `Given` unless environment changes behaviour.
- Use `Background` for shared preconditions; use `Scenario Outline`/`Examples`
  when one rule and action hold across varied input and expected values. Keep
  distinct lifecycle states, rules, or failure outcomes as separate `Scenario`
  blocks rather than folding them into a generic table. Add tags only by
  convention or explicit requirement.

### Examples

Keep steps at the observable system boundary and split compound outcomes:

```txt
BAD (imperative + internal leak):
  Scenario: User logs out
    When the handler calls revokeGeneration(actor_id)
    And the test mock resets
    Then revokeGeneration returns nil

GOOD (declarative product voice):
  Scenario: Retired account link is refused before running a tool
    Given the caller logged out and retired their account link
    When the caller requests customer data using that link
    Then the request is rejected with error code "invalidated"
    And no customer-data tool runs
```

```txt
BAD (two behaviours in one scenario):
  Scenario: Create API token and reject expired token
    When the member creates a token
    Then the token works, and then also after expiry it returns 401

GOOD (separate scenarios for distinct lifecycle rules):
  Scenario: Active token authorizes member requests
    Given the member holds an active API token
    When the member calls the protected endpoint
    Then the request succeeds

  Scenario: Expired token is rejected
    Given the member holds an expired API token
    When the member calls the protected endpoint
    Then the request is rejected with status 401
```

Orient a newcomer in `Feature:`/`Rule:` and keep steps jargon-free while
preserving exact contract values:

```txt
BAD (missing context + unexplained jargon):
  Feature: Broker TTL fencing
    Rule: Stale nonce rejection
      Scenario: Consumer evaluates elapsed setup authority
        Given request_id identifies setup state beyond the 5m TTL
        When the broker consumer processes the callback
        Then the consumer returns state_expired

GOOD (plain context + exact contract literals):
  Feature: Temporary setup links expire after five minutes
    Customers connect their chat workspace to their account through a one-time
    setup link. Links expire quickly so an old or leaked link cannot grant
    access.

    Rule: Expired setup links cannot start account linking
      Scenario: Setup link older than five minutes is rejected
        Given a setup link created more than 5 minutes ago for "request_id"
        When the customer completes the setup callback
        Then the request is rejected with error code "state_expired"
        And no account link is created
```

## Living spec

Write one `Feature:` per `.feature` file, named for the capability rather than
a delivery slice. Beneath `Feature:`, write 2–4 plain lines explaining what the
capability does in the product, who uses it, and why this boundary matters so a
newcomer can orient without reading code. Note any enduring non-goals it
deliberately excludes so future changes do not undo them. Beneath `Rule:`, add
1–2 plain lines stating the business guarantee when the rule title alone is not
self-evident. Descriptions do not test requirements; express every enforceable
contract or invariant in scenarios. Leave out project metadata, Markdown
headings, and code fences.

```gherkin
Feature: {capability}
  {What this capability does, who uses it, and why the boundary matters.}

  Rule: {one business guarantee}
    {Optional 1–2 plain lines of context if the title needs it.}

    Scenario: {one required behaviour}
      Given {a relevant starting state}
      When {an actor takes an action}
      Then {an observable outcome or required guarantee holds}
```

## Newcomer check

Reread the `.feature` file (or fenced Gherkin block) without repo memory, using
only root `GLOSSARY.md` (or `CONTEXT.md`) alongside it:

1. Does `Feature:` orient a newcomer to what the capability does, who uses it,
   why this boundary matters, and any enduring non-goals?
2. Does each `Rule:` and `Background` provide the business context needed to
   read its scenarios without opening source code, including what risk the rule
   prevents when not obvious?
3. In every scenario, can a newcomer spot the actor (named consistently across
   scenarios), action, and observable outcome in plain English without decoding
   unexplained acronyms, internal jargon, or implementation steps?
4. Are steps and `Examples:` tables concise and readable (clear column headers
   and meaningful values, not cryptic codes) while keeping exact contract
   values (statuses, error codes, field names, timing) and behaviour intact?

If a newcomer would need to read code or ask what a term means to understand
the contract, rewrite and recheck.

## Correctness check

Before accepting or rewriting scenarios, check with full context (code, ADRs,
sibling living specs, and source intent) whether each scenario specifies the
right behaviour—not merely well-written behaviour. Name which check failed for
every finding:

1. **Domain and user truth:** Does the scenario express what the product should
   actually guarantee, rather than encoding a bug, stale assumption, or
   blindly mirroring current code?
2. **Contract strength (falsifiability):** Could a broken implementation still
   satisfy the `Then` steps (for example, asserting status `200` without
   checking the promised side effect or refusal)?
3. **Consistency:** Does the scenario contradict another `Rule`, scenario,
   ADR, or living spec?
4. **Reality alignment (living specs):** Has the `.feature` file drifted from
   real system behaviour or external contracts?

Prove checks 2–4 from repo or spec evidence. Raise check 1 as targeted
challenge questions for the author when a scenario clashes with the stated
`Feature:`/`Rule:` goal or looks like accidental implementation behaviour;
never silently change required behaviour.

**Signal-to-noise bar:** Flag a scenario only when you can name a concrete
broken implementation that would still pass it, a cited contradiction or drift,
or a specific clash with the stated `Feature:`/`Rule:` goal. Do not
re-litigate settled ADRs or invent unasked-for requirements.

## One executable source

Acceptance runners load the living `.feature` files directly. Keep step
implementations and fixtures beside the test code; avoid package-local copies
of the same scenarios. Select each suite's owned features and fail on empty
selections, undefined steps, or pending steps.

Project scenarios and deltas are proposal or historical snapshots, not a
second current contract. Structural validation is not proof of Gherkin syntax
or passing acceptance tests; use the project's runner to parse and verify it.
Record any required checks that cannot run as verification gaps.

## Placement and lifecycle

Keep the change's problem, solution, scope, and rationale in the project spec;
put lasting operational instructions in a README or runbook, enduring
capability non-goals in the living `Feature:` description (or `AGENTS.md` WHY),
and durable architectural rationale in an ADR. Link these from the feature
description when useful. Planning identifies target living specs without
publishing unbuilt behaviour as current truth. Implementation updates the
living features and their acceptance tests together.

## Migration

Read a legacy Markdown living spec as the baseline, then plan its conversion
with the implementation. Preserve all durable requirements: turn normative
prose into scenarios, move supporting detail to its lasting home, and split
multiple `Feature` blocks into capability files. Replace test-local copies
with direct loading, update links, and remove the superseded
living Markdown. A format-only conversion preserves behaviour; any changed
behaviour needs a delta. Leave historical project snapshots and
revision-pinned references intact.

## Behavioural Delta

When a project changes behaviour a living spec already holds, its project spec
records the change against a pinned baseline: the behaviour accepted just
before this project, not whatever the living spec says later. Group scenarios
under `### ADDED`, `### MODIFIED`, `### REMOVED`, or `### RENAMED`. MODIFIED
shows
the baseline and updated scenarios; REMOVED gives the reason and the
migration. Include any `Rule` or `Background` context needed to interpret a
scenario snapshot. A new capability says the baseline is absent and uses
ADDED.

Start each fenced Gherkin snapshot with the living spec's `Feature:` title.
Append a label such as `(baseline)`, `(updated)`, or
`(added: name-only staff entries)` so readers can tell which snapshot they're
looking at and no two titles in the project spec are identical. Leave the
living `.feature` title unchanged.

````markdown
## Behavioural Delta

- **Baseline:** `docs/specs/{capability}.feature` at `{commit}`

### MODIFIED

**Baseline:**

```gherkin
Feature: {capability} (baseline)

  Scenario: {existing behaviour}
    Given {starting state}
    When {action}
    Then {observable outcome}
```

**Updated:**

```gherkin
Feature: {capability} (updated)

  Scenario: {updated behaviour}
    Given {starting state}
    When {action}
    Then {observable outcome}
```
````

## Linking

A project spec's `## Living Specifications` section links each existing living
spec with the behaviour it owns. Write a living spec that doesn't exist yet as
inline code, not a link, because `make check-specs` fails on broken links. When
nothing durable changes, say so and point to the relevant operational docs.
