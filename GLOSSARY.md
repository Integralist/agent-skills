# Agent Skills Glossary

Shared terms for how this repository plans, splits, and builds features.

## Delivery and execution

### Slice

A thin vertical cut of a feature that delivers one verifiable behaviour (or
staged, fail-closed seam) across every system layer it touches, sized for one
human-reviewable PR. Teams ship work in thin slices so every merge is easy to
understand, verify, and revisit, and never exposes half-formed behaviour to end
users.
_Avoid_: Big-bang slice, horizontal layer

### Walking skeleton

The thinnest end-to-end slice of a runnable feature: minimum local harness plus
one narrow working path, failing closed on everything not built yet. Starting
with a walking skeleton proves real service wiring early without packing full
variants or hardening into the first PR.

### Slice milestone

A checkable outcome that marks what must work when a slice finishes. Milestones
let a plan track real progress without locking engineers into specific file
lists before coding starts.
_Avoid_: Plan task

### Implementation task

One self-contained coding step compiled for a slice, with a failing test first
and the smallest change to pass it. Tasks give an engineer or agent a clear
unit of work; several tasks can serve one slice milestone, and one task can
support several milestones.
_Avoid_: Slice milestone

### PDD milestone

A project-level checkpoint in Product-Engineering Discovery and Design (PDD)
where stakeholders approve scope, specs, or architecture. Keeping PDD milestones
separate from slice milestones stops sign-off gates from colliding with
engineering delivery steps.
_Avoid_: Slice milestone
