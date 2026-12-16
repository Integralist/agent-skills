# TLC runner, modeling, and translation guide

Load this guide before writing or running a TLA+ model from
[tla-model](../SKILL.md).

## Runner resolution

Inspect the target repository first (its `Makefile`, `.mise.toml`, scripts,
or CI workflow) and reuse its configured TLA+ command when present. Otherwise
pick the lightest available runner in this order:

1. **Existing local TLC:** `tlc` on `PATH`, or
   `java -XX:+UseParallelGC -cp "$TLA2TOOLS_JAR" tlc2.TLC` when Java 11+ and
   `tla2tools.jar` are already installed.
2. **Isolated `mise` Java (no permanent system JDK):** When `mise` and a local
   `tla2tools.jar` are available (or after asking the user to fetch
   `tla2tools.jar` to a scratch path):

   ```bash
   mise exec java@21 -- \
     java -XX:+UseParallelGC -cp "$TLA2TOOLS_JAR" \
     tlc2.TLC -config Model.cfg Model.tla
   ```

3. **Container runner (Docker or Apple Container):** Run TLC inside a
   disposable container mounting the model directory read-write (TLC writes a
   `states/` directory unless `-cleanup` or `-metadir` is set):

   ```bash
   docker run --rm -v "$MODEL_DIR:/work" -w /work <tlc-image> \
     java -XX:+UseParallelGC -cp /opt/tla2tools.jar \
     tlc2.TLC -cleanup -config Model.cfg Model.tla
   ```

   Inspect whether the repo already pins a TLA+ image before choosing one; if
   not, confirm the image with the user rather than pulling an unvetted image
   silently.
4. **PlusCal translation (`--pluscal` only):** Translate the embedded PlusCal
   algorithm before running TLC:

   ```bash
   java -cp "$TLA2TOOLS_JAR" pcal.trans Model.tla
   ```

5. **Fallback:** If no runner can execute TLC, stop, state why TLC did not run,
   and fall back to Tier 1 Python BFS in
   [STATE-MODEL.md](../../shared/STATE-MODEL.md), explicitly flagging liveness
   and fairness checks as unchecked scope.

Always parse first with `tla2sany.SANY` (or let TLC parse) and pass
`-workers auto` on multi-core runs. Use `-deadlock` only when terminal states
are intentionally modeled as stuttering or stopping—never to silence an
unexpected deadlock.

## Minimal `.tla` and `.cfg` structure

Keep models abstract—omit serialization, HTTP headers, SQL details, and logging
that do not affect state transitions.

```tla
---- MODULE PaymentRetry ----
EXTENDS Naturals, FiniteSets

CONSTANTS Orders, MaxRetries
VARIABLES status, charged, attempts
vars == <<status, charged, attempts>>

TypeOK ==
  /\ status \in [Orders -> {"pending", "paid", "failed"}]
  /\ charged \in [Orders -> 0..2]
  /\ attempts \in [Orders -> 0..MaxRetries]

NoDoubleCharge == \A o \in Orders : charged[o] <= 1
EventuallyResolved == \A o \in Orders : <>(status[o] \in {"paid", "failed"})

Spec == Init /\ [][Next]_vars /\ WF_vars(Next)
====
```

Pair every `.tla` module with a `.cfg` file:

```txt
SPECIFICATION Spec
CONSTANTS
  Orders = {o1, o2}
  MaxRetries = 2
INVARIANT
  TypeOK
  NoDoubleCharge
PROPERTY
  EventuallyResolved
```

- Keep `CONSTANTS` small first (2–3 actors, 1–2 items, small retry caps) so
  exhaustive checking finishes in seconds, then widen once clean.
- Use `SYMMETRY` only for interchangeable model values when checking safety
  invariants; avoid relying on symmetry reduction for subtle liveness checks
  without verifying TLC's symmetry caveats.

## Common TLC traps

- **Unbounded state explosion:** Unbounded sequence numbers, timestamps, or
  retry counts make TLC run forever. Bound counters in the model or add a
  `CONSTRAINT` in `.cfg`—and always report bounded scope in your summary.
- **Missing `UNCHANGED`:** Every action must constrain every variable (either
  with `v' = ...` or `UNCHANGED v`). Missing variables let TLC pick arbitrary
  next values or fail with an evaluation error.
- **Trivial liveness failures from stuttering:** Without weak or strong
  fairness (`WF_vars(...)` / `SF_vars(...)`), TLC can stall forever in a
  stuttering loop. Add fairness only for transitions the real system actually
  guarantees to keep trying (such as background retries), not for external user
  actions.
- **Weakening invariants:** When TLC finds a counterexample, fix the protocol
  or clarify the contract—never loosen the invariant just to get a green run.

## Translating counterexamples into Gherkin

Convert each meaningful TLC error trace into a declarative Gherkin `Scenario`
for `spec.md` or `docs/specs/<capability>.feature`:

- Strip TLA+ mechanics (`vars`, model value IDs like `o1`, internal helper
  sets) and name the real domain actors, actions, and failure conditions.
- Put the triggering state and concurrent/fault condition in `Given`/`When`,
  and put the broken invariant's real-world guarantee in `Then`.
- Note the model's checked bounds (for example, "checked for 2 concurrent
  clients and up to 2 retries") beside the design notes so readers know what
  was proved and what remains out of scope.
