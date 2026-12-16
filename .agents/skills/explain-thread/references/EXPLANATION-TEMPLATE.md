# Explanation Template

Read this before writing the explanation. Omit empty sections, and choose
`## Proposal`, `## Solution`, or `## What the comment means` to match whether
the thread describes a shipped fix, an idea, or a cryptic remark.

````md
<System or topic> (<what it is and what it does in plain English>):
<What the thread or focus comment is getting at in 1–2 sentences.>

<Focus quote and speaker attribution, when zooming in on one comment.>

## Context

<What started the thread and the one-hop background (prior threads, projects,
or terms) the speakers assume you already know.>

## Problem

<What people or systems are trying to do, where things fall short today, who is
affected, and why it matters. State missing motivation honestly.>

## Proposal / Solution

<How the suggested change, idea, or remark connects to the problem, carrying
forward the concrete example from Problem. Separate agreed decisions and
shipped behaviour from individual suggestions.>

```text
<Optional: valid Mermaid source starting with sequenceDiagram, flowchart, or
stateDiagram-v2; never ASCII art. Omit when no useful flow exists.>
```
[Open in mermaid.live](<url>)

## Stated vs. inferred

- **Stated:** <What the speakers explicitly said or agreed to.>
- **Inferred:** <The unspoken bridge or problem/solution framing inferred to
  make the remark land.>
- **Open / gaps:** <Optional: unresolved questions, disagreements, or links
  that could not be read.>

Sources: <thread link, focus message link, and any followed references>
````
