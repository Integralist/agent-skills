---
name: grill-with-docs
description: >-
  Grill relentlessly to sharpen a plan, decision, or idea while recording ADRs
  and domain glossary inline. Use when stress-testing a design or plan against
  domain models and capturing architectural decisions.
metadata:
  model-tier: complex
  source: https://github.com/mattpocock/skills/blob/658d53e6ded8cc0eaa26a96e0580bee9381ca0e3/skills/engineering/grill-with-docs/SKILL.md
  source-status: modified
---

Read and follow [grilling](../grilling/SKILL.md) for the interview, and read
and follow [domain-modeling](../domain-modeling/SKILL.md) to keep the glossary
and ADRs current as terms and decisions settle.

When the discussion surfaces three or more interacting states, concurrent or
distributed protocols, or protocol-security races (such as TOCTOU, replay, or
revocation windows), stress-test the transitions with
[STATE-MODEL.md](../shared/STATE-MODEL.md) before locking decisions or moving
to a spec.
