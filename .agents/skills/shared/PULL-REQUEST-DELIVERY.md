# Pull Request Delivery

Use this guide to decide whether implementation work belongs in one pull
request, a stack, or independent pull requests.

## Choose the delivery shape

First group work into **review units**. A review unit is a coherent change that
stays buildable, testable, and easy for a human to understand, review, and
revisit later.

Default to **one thin vertical slice per PR** (or stack layer). Combine
multiple slices into one PR only when the combined diff stays small and tightly
coupled; never pack several multi-subsystem slices onto one branch. Never
derive one PR or stack layer per task automatically—group by review coherence
and dependency, not task count.

- **Single PR** — one thin slice, or tightly coupled work where splitting would
  leave an untestable intermediate state.
- **Stack** — two or more dependent slices that must merge in order, where
  separate PRs keep each review small and clear.
- **Independent PRs** — slices that can merge in any order without relying on
  each other's code.

Every intermediate PR must **fail closed** on routes, policies, or behaviours
not yet ready for end users (for example, staging a route behind disabled
OPA/policy admission with deny tests, then enabling it in a later PR).

## Recommend a stack

Recommend stacked PRs only when all these hold:

- The work has at least two dependent review units.
- Every layer passes its relevant tests and checks.
- Each higher layer depends on the layer directly below it.
- Separate reviews are clearer than one combined review.

When a stack is recommended and no delivery choice has been confirmed, show the
proposed grouping and wait for the user to accept, change, or decline it:

```txt
I recommend a 2-layer stacked PR:

1. Foundation — Tasks 1–3
2. API integration — Tasks 4–6, based on Foundation

Each layer remains testable and reviewable on its own.
```

## Record the decision

Record the confirmed shape in a `Pull Request Delivery` section:

````md
## Pull Request Delivery

- **Mode:** Stack

| Layer | Base                | Includes  | Branch              |
| ----- | ------------------- | --------- | ------------------- |
| 1     | `{trunk}`           | Tasks 1–3 | `{foundation}`      |
| 2     | `{foundation}`      | Tasks 4–6 | `{api-integration}` |
````

For a stack, list layers bottom to top. For one PR, use one row. For independent
PRs, give each row the trunk as its base.
