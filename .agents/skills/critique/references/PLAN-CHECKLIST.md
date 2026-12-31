# Plan Execution Quality Checklist

Apply only when critiquing implementation plans or task lists (`plan.md`,
`tasks*.md`, or slice/milestone documents).

## Spec conformance (plans with a spec)

Judge whether the plan would satisfy the spec, not whether it mentions it.

- **Give every scenario a verdict.** Work from the spec's `Acceptance Criteria`
  and `Behavioural Delta`, not the plan's own list. Count a scenario repeated
  in both once, and the same title under different `Rule`s separately. For
  each, ask: if its milestone were done and its command passed, would that
  prove every `Then` step, for every example row, at the boundary agreed in
  `Testing Seams`? For removed behaviour, would it prove the behaviour is gone?
  - *Proved:* yes.
  - *Weak:* the check could pass while a `Then` step is false, such as by
    mocking the agreed boundary, skipping rows, or not selecting the scenario.
  - *Missing:* no milestone or no check covers it.
  - *Contradicted:* the plan states different behaviour, or a different
    contract value or agreed decision, from the spec.

  Return one line per scenario (name, milestone, verdict) plus the total, and
  a finding for each one that is not *proved*.
- **Give every milestone a reason.** Flag any that traces to no criterion,
  agreed decision, or groundwork another milestone needs, and anything the
  spec lists as `Out of Scope`.
- **Keep open questions open.** Flag an unresolved spec question that the plan
  answers by assumption instead of carrying as a gate or blocker.
- **Keep the spec the only copy.** Flag scenario steps, example tables, or
  contract values restated where a name would do.

## Execution quality

- Scope drift into unrequested refactors, renames, or cleanup.
- Required files missing from the File Changes table.
- Tasks or milestones without pass/fail signals (e.g. "improve X", "clean up Y")
  or `**Verify:**` lines lacking a command and expected output.
- Dependencies on another slice's task, file, type, or contract missing from
  Blocked by, Consumes, or Produces.
- Application integration coverage missing a runnable local path, named real
  layers and mocked upstreams, contract checks, or isolated lifecycle commands.
  Flag handler-only mocks labelled as end-to-end evidence, live-service
  fallback, or a required harness deferred past the slice that needs it
  (respect recorded non-applicability and agreed exceptions).
- Oversized slices: greenfield harness/infra, multiple behaviours, or full
  adversarial/capacity matrices packed into one slice (for example, >4
  milestones or >10 scenario rows) when a thinner, human-reviewable PR split is
  testable.
- Unsafe intermediate states: staged routes, policies, or partial slices that
  do not explicitly fail closed (such as disabled policy/OPA admission or
  feature flags with deny tests) until later activation.
- Missing error paths, partial failures, concurrent callers, rollback, or
  existing-data migration cases in the plan (they may live in a named follow-up
  hardening slice as long as earlier slices fail closed).
- Bloat: shared plan sections or repo-rule boilerplate copied into
  slices/tasks instead of linked, or dense contracts left uncollapsed.
