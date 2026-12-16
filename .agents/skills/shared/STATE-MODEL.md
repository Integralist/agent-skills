# State modeling and invariant checks

For non-trivial state machines or concurrent protocols, exhaustively explore
reachable states before locking a design, spec, plan, or bug hypothesis. Skip
for linear workflows, static config, or simple CRUD.

**When to use it:**

- Three or more interacting lifecycle states, retries, timeouts, expiry, or
  idempotency windows.
- Concurrent or out-of-order actors, message drops/duplication/reordering, or
  crash/restart recovery.
- Protocol-level security invariants: time-of-check/time-of-use (TOCTOU) races,
  token replay or revocation windows, double-spend, lease/fencing races, or
  authorization state transitions.
- Progress or liveness requirements (for example, every accepted request must
  eventually reach a terminal state without getting trapped).

## Choose a tier

1. **Tier 1 — Disposable Python BFS (default):** Use a zero-dependency Python
   stdlib script in `/tmp/` for small or local state machines (typically up to
   a few thousand states) checking safety invariants, deadlocks, and bounded
   terminal reachability.
2. **Tier 2 — TLA+ / TLC (escalate):** Read and follow
   [tla-model](../tla-model/SKILL.md) when the design needs temporal liveness
   or fairness (`WF`/`SF`), distributed crash/restart and network failure
   interleavings, symmetry reduction over larger state spaces, or a durable
   protocol model worth persisting and re-checking in CI. If no TLC runner is
   available, fall back to Tier 1 and report liveness/fairness as unchecked
   scope.

## Tier 1 rules (Python BFS)

1. **Disposable stdlib model:** Keep the scratch script outside the repo (e.g.
   `/tmp/`). Model minimal finite state (hashable/frozen), pure transitions
   returning `(action, next_state)`, and agreed invariants. Never weaken an
   invariant to make the model pass.
2. **Bounded BFS exploration:** Explore breadth-first with a finite state cap
   (e.g. 500–2,000 states). Keep exploring past broken invariants so one run
   surfaces multiple failures. Check both deadlocks (non-terminal states with
   no outgoing transitions) and inescapable traps (non-terminal states that can
   no longer reach any terminal state).
3. **Consistent report:** Print `states_explored`, whether `state_cap` was
   reached (report any truncation as unchecked scope), every broken invariant
   with its shortest action trace, any deadlocks, and any non-terminal trap
   states.
4. **Feed findings back into the artifact:**
   - **Design / Grilling:** Turn deadlocks, traps, and illegal paths into open
     questions or explicit boundaries.
   - **Specs:** Turn broken invariants, protocol-security races, and missed
     edge paths into Gherkin scenarios in `spec.md`.
   - **Plans:** Add missing recovery milestones (and link outcome diagrams per
     [OUTCOME-DIAGRAMS.md](./OUTCOME-DIAGRAMS.md) when helpful).
   - **Debugging:** Replay each reported bug trace as a failing test against
     real code. If it does not reproduce, assume the model is wrong until
     proven otherwise.
5. **Optional visual projection:** When readers benefit from a statechart,
   project the explored graph to plain-English Mermaid `stateDiagram-v2`
   (collapsed without merging states that break different rules, marking
   failing states red and states that can reach them amber) and read and
   follow [conventions-mermaid](../conventions-mermaid/SKILL.md) to validate
   and show it.
