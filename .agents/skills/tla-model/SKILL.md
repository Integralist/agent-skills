---
name: tla-model
description: >-
  Model concurrent, distributed, or security-critical protocols in TLA+ and
  check invariants, deadlocks, and liveness with TLC. Use when a design spans
  multi-actor interleavings, crash/retry/reordering failure modes, TOCTOU or
  replay/revocation races, liveness/fairness properties, or when STATE-MODEL.md
  escalates past Python BFS.
argument-hint: "[--persist[=<path>]] [--pluscal] [steering]"
metadata:
  model-tier: complex
---

Model a protocol or state machine in TLA+, run the TLC model checker against a
finite instance, and feed verified counterexamples back into specs, designs, or
tests. Skip for linear workflows, simple CRUD, or single-actor state machines
that Tier 1 Python BFS in [STATE-MODEL.md](../shared/STATE-MODEL.md) already
covers cleanly.

**Never report unchecked TLA+.** Run the SANY parser and TLC on every model
before stating that an invariant or property holds. If no TLC runner can
execute, stop and report the missing runner explicitly, then fall back to
Tier 1 Python BFS in [STATE-MODEL.md](../shared/STATE-MODEL.md) and mark any
temporal liveness or fairness checks as **unchecked scope**.

**Notation.** Write raw TLA+ by default—it models concurrent actors,
non-determinism, and distributed message interleavings directly without a
translation step. Pass `--pluscal` only when modelling a sequential-style
multi-step algorithm whose control flow is clearer as pseudocode; translate it
with `pcal.trans` before running TLC.

**Disposable by default; persist only when earned.** Put scratch models in
`/tmp/tla-<slug>/` (`<Model>.tla` and `<Model>.cfg`), capture findings in
durable artifacts (Gherkin scenarios, open questions, ADRs, or failing tests),
and delete scratch files afterward. Persist the model only with
`--persist[=<path>]` or after explicit user approval when the model earns
ongoing maintenance:

- **Persist to `docs/models/<name>/`** (or the repo's established model
  directory) when the repo owns a durable, evolving distributed or
  security-critical protocol (consensus, replication, leases/fencing,
  outbox/saga coordination, token revocation) that engineers or CI should
  re-check whenever the protocol changes.
- **Persist to `projects/<project>/models/`** (or attach as an Issue Artifact
  for GitHub-tracked projects) when reviewers need to inspect the checked model
  and command output during a design or spec review, then decide at completion
  whether to promote or discard it.
- **Keep disposable** when the model only settles a one-off design question or
  bug reproduction whose guarantees will live in Gherkin scenarios and tests.

Before writing or running a model, read
[references/TLC-GUIDE.md](references/TLC-GUIDE.md) for runner resolution,
`.tla`/`.cfg` structure, common TLC traps, and Gherkin translation.

1. **Scope the model.** Name the actors, failure modes (retries, drops,
   reordering, duplicate delivery, crash/restart, clock skew, expiry), minimal
   state variables, safety invariants (what must never happen, including
   protocol-security rules such as no double-spend, no stale-fencing write, or
   no revoked-token use), and any liveness/fairness properties (what must
   eventually happen).
2. **Resolve a TLC runner.** Inspect the target repository's own task runner or
   tool config first (such as its `Makefile`, `.mise.toml`, or CI config),
   then try in order per [references/TLC-GUIDE.md](references/TLC-GUIDE.md):
   native `tlc` / `tla2tools.jar`, isolated `mise exec` Java, or a container
   runner (Docker / Apple Container). Do not install a permanent system-wide
   JDK without asking. If no runner can execute, report the gap and fall back
   to Tier 1 Python BFS.
3. **Write minimal `<Model>.tla` and `<Model>.cfg`.** Include a `TypeOK`
   invariant, explicit `Init` and `Next` actions, small finite `CONSTANTS` (and
   `SYMMETRY` sets where valid), and the agreed invariants/properties. Never
   weaken an invariant or hide a failure mode to make TLC pass.
4. **Run TLC and inspect bounds.** Capture distinct states explored, diameter,
   deadlock status, any truncated depth/state cap (report truncation as
   unchecked scope), and the shortest counterexample trace for every violation.
   When debugging an existing codebase, replay each counterexample as a failing
   test against real code before trusting the model. Before trusting a green
   run, explain each invariant in plain English for human review, intentionally
   break a transition or guard to confirm TLC catches it, then restore the
   model and re-run TLC.
5. **Feed findings back and settle persistence.** Turn broken invariants,
   deadlocks, and liveness violations into plain-English Gherkin scenarios in
   `spec.md`, design/grilling questions, recovery milestones, or regression
   tests. Optionally project a compact statechart by reading and following
   [conventions-mermaid](../conventions-mermaid/SKILL.md). Clean up
   `/tmp/tla-<slug>/` unless persisting; when persisting, record the exact
   runnable TLC command and tested bounds in a comment header or sibling README.
