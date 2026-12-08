# Technical Documentation Pillars

Read these standards before auditing an existing document or drafting a new
one. Apply them together; each document should remain short and useful to its
intended reader.

## 1. Brevity

Omit needless words, following
[CONCISE-PROSE.md](../../shared/CONCISE-PROSE.md). Judge sections as well as
sentences: remove prose already expressed by a table or diagram, and history
no current reader needs (it belongs in git or a linked ADR). Keep a neutral,
expert voice without frustration, hype, or asides. Use emoji only as status
cells in a table (`✅` or `❌`); GitHub callouts render their own icons.

## 2. Why and what, not how

Document intent, domain models, constraints, trade-offs, and boundaries.
Leave implementation mechanics to code and tests, the reliable record of how.
Explain a flow or lifecycle with a diagram or contract rather than a code
walkthrough.

## 3. Visualise simply

Use a Mermaid diagram of 15 nodes or fewer for architecture, workflows, and
lifecycles, reading and following
[conventions-mermaid](../../conventions-mermaid/SKILL.md).
Delete prose the diagram replaces. Use a table for many dimensions across
many cases, such as environment matrices or permission grids. Use indented
text for a chain or hierarchy too simple to diagram. Use plain role labels in
diagrams and match component names to the prose.

## 4. Decouple from volatile code

Leave out file paths, line numbers, private functions and classes, internal
variable names, and pasted source; they rot on the next refactor. Use stable
domain terms and public boundaries. When an example is essential, give a
generic schema or contract.

## 5. One document, one purpose

Prefer smaller, focused documents over cramming multiple topics onto one page.
Splitting details into well-scoped files lowers cognitive load and reading time.
Call out sections or subtopics that belong in their own document and link
related files together.

## 6. Newcomer clarity

Write so someone new to the repo and its parent systems can follow the
document without reading code or opening every link. Follow
[NEWCOMER-NARRATIVE.md](../../shared/NEWCOMER-NARRATIVE.md#narrative-craft)
for system orientation and term linking, skipping its `Problem`/`Solution`
structure and 150-word target; narrow the background only when the user asks
for a specialist-only reference.

- **Orient up front:** Place the system, its role, and its users before diving
  into details (linking the system's `GLOSSARY.md` or legacy `CONTEXT.md`
  heading when one exists).
- **Link or gloss once by role:** Link unfamiliar project terms to
  `GLOSSARY.md` (or `CONTEXT.md`) on first use. When no entry exists, add a
  short parenthetical gloss of its role here—expanding an acronym is not
  enough—without explaining standard industry concepts at length.
- **Stay self-contained and consistent:** Keep enough inline context for the
  document to make sense without following links, and reuse exact names across
  prose and diagrams.

### Newcomer check

Reread the finished document without repo memory before delivering it. Confirm
the opening places the system and its users, unfamiliar terms and actors are
linked or glossed by role on first use, diagram labels match the prose, and
the target reader can grasp the document's purpose and behaviour without
reading code or clicking every link. Revise and recheck if anything fails.
