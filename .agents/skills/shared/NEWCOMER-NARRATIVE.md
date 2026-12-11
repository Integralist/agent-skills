# Newcomer narrative and diagram

Explain behaviour and purpose to a reader new to the repo and its parent
systems, not a file or endpoint catalogue. Aim for ~150 words of prose across
`Problem` and `Solution` (a target, not a cap—keep context needed to stand
alone).

## Narrative craft

- **Open with the system's role:** Check root `GLOSSARY.md` (or legacy
  `CONTEXT.md`). If the primary system has a heading there, link its first
  mention instead of adding a parenthetical gloss; otherwise state what the
  project does in plain words up front (check `README.md` if needed).
- **Follow one concrete example:** Start `Problem` with what a person or system
  is trying to do, show where old behaviour falls short, and continue the same
  example in `Solution` to show what happens now and why it matters. Do not
  stop at an intermediate step if a later step explains the payoff.
- **Link glossary terms, gloss the rest once:** On first mention of any
  unfamiliar system, component, or term, link to its `GLOSSARY.md` or
  `CONTEXT.md` heading when one exists—relative path in repo files; full
  `https://github.com/<owner>/<repo>/blob/<branch>/<file>#<slug>` URL in GitHub
  PRs and issues (default branch, or the PR's head branch if this PR adds the
  entry), with lowercase hyphenated slugs (`## Trellis` → `#trellis`). When
  no heading exists, add a short parenthetical gloss of its role in this
  example—expanding an acronym is not enough. Declare any short alias at first
  mention; otherwise reuse exact names across prose and diagram labels.
- **Scannable paragraphs:** Never pack `Problem` or `Solution` into one dense
  wall of text. Use **1–2 short, blank-line-separated paragraphs** per section
  (or up to 5 short bullets in `Solution`), keeping ~1–3 sentences per
  paragraph.
- **Problem:** Stand alone. Introduce prerequisite concepts before dependent
  terms. Give readers enough context to place the product and its users,
  even if they don't follow a link. Say what someone needs to do and what
  goes wrong today. Don't explain the problem by listing missing tools or
  controls.
- **Solution:** Open with what changes for the person, request, or system,
  not what gets installed or configured. Follow the example to its outcome
  in plain words. Name a component only when its job matters, and explain
  that job on first mention. If testing matters, say what it proves after
  the flow. Put ports, file lists, commands, and settings in supporting
  details unless readers need them to understand the behavior. State what
  stays unchanged when it matters. Claim benefits only with evidence.

## Flow diagram

Include one concise Mermaid diagram inside `Solution` using plain role labels;
omit only when no useful flow exists. Use `sequenceDiagram` for requests and
hand-offs, `flowchart` for branches or relationships, or `stateDiagram-v2` for
states. Separate setup from runtime, mark new or changed elements against
unchanged context, and include a refusal path when useful. Read and follow
[conventions-mermaid](../conventions-mermaid/SKILL.md) for syntax, layout,
and the chat format, and confirm diagram labels match the prose.

## Newcomer check

Reread `Problem` and `Solution` without repo memory: verify the opening
links or defines the primary system, paragraphs are short and separated (at most
2 per section, no walls of text), every term and actor is linked or glossed on
first use with consistent names. Without opening supporting details, can a
newcomer say who is affected, what goes wrong today, and what happens
differently? If they can only list components or files, rewrite and recheck.
