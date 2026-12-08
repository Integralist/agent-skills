# Writing guide

Write plainly and keep instructions proportional to the decisions they guide.

**Shape.** Use short paragraphs with bold labels, each doing one job. Give one
default path and only the exceptions that matter. Number ordered steps
sequentially, 1, 2, 3. State completion conditions where a handoff or decision
would otherwise be ambiguous, rather than appending them to every step.

**Human-first entry point.** Keep `SKILL.md` direct and focused on the purpose,
scope, core workflow, handoffs, key decisions and gates, and deliverable. A
human should understand the moving parts and feel comfortable maintaining the
workflow after one pass. Put specialized procedures, schemas, and templates in
concise references for readers and agents who need those details. Do not turn
the entry point into an empty index; explain the core coordination.

**Rules.** State the behaviour you want. Keep prohibitions for hard guardrails
and pair them with the safe alternative. Explain why where it helps the agent
handle an unlisted case. Write each rule once; cut redundant instructions,
duplicates, and facts cheaply discoverable from code, configuration, or
`--help`. Preserve unwritten conventions, gotchas, and empirical fixes for
observed model blind spots (such as newcomer system-role context). Keep small,
stable facts inline when extracting them would only add a read.

**Reader-facing output.** When a skill produces human-facing prose (docs, PRs,
specs, plans, reviews, reports, decisions, or explanations), include newcomer
clarity and a no-repo-memory check. When `shared/NEWCOMER-NARRATIVE.md` exists
in the skill tree (as in
[NEWCOMER-NARRATIVE.md](../../shared/NEWCOMER-NARRATIVE.md)), link it and
scope out its `Problem`/`Solution` headings or 150-word target if the
deliverable is not a change narrative; otherwise state the core checks inline
(orient the system and users up front, link `GLOSSARY.md`/`CONTEXT.md` or
gloss unfamiliar terms by role on first use, and match names across prose and
diagrams). Skip this for mechanical, code-only, or agent-only skills.

**Leave room to think.** Teach house deltas, not textbook basics or starter
scripts that bury them. State invariants, risk scaling, and pass/fail checks
instead of fixed turn scripts, stacked self-reviews, or unconditional subagent
pipelines. Ban failure modes rather than normal domain terms. Keep shared
files especially lean: isolate rare fallbacks in conditional references so
callers do not pay an always-on context tax.

**Size.** When rewriting agent-facing instructions, measure combined UTF-8
bytes before and after: the main file plus all its references. Count moved
content once. Default to a net reduction; if preserving behavior requires more
text, explain why and get the user's approval before editing. Do not move rules
to references just to make the entry point look shorter.

**Examples.** Add a template or a BAD/GOOD pair when it resolves real ambiguity,
not for every output. Prefer concrete artifacts and verbs:

```txt
BAD:  Helps with documents.
GOOD: Create, edit, and analyze .docx files. Use when ...
```

**Vocabulary.** Prefer familiar words over coined labels. A strong term such
as "relentless", "frontier", or "tracer bullet" can carry a useful approach;
define it once when needed, then reuse it rather than its explanation.

**Portability.** Name other skills in plain words and link to their files,
rather than relying on slash-command syntax. Give explicit commands instead
of harness-specific context injection. Judge the total required reading and
tool work, rather than the length of `SKILL.md` alone. Match specificity to
the file's scope: in global skills and shared references, state the invariant
and tell the agent to inspect each repo's own `Makefile`, task runner, or
config instead of hardcoding target names, variables, keywords, or domain
terms from the repo that inspired the rule. Keep repo-specific names in that
repo's `AGENTS.md` or project-local skills, and label any illustrative example
explicitly (`such as ...`).

**Pointers and handoffs.** Link named files and sections to exact targets;
name structures accurately and avoid “above” or “below” unless unique and
immediate. Load references before use. When invoking another skill, link its
`SKILL.md` explicitly (`read and follow [<name>](../<name>/SKILL.md)`,
adjusting the relative path from `references/`) rather than naming the skill
bare; bare names break portability and leave harnesses guessing whether to load
it. Adjust surrounding prepositions and purpose phrases so the sentence still
reads cleanly (`read and follow ... across`, not `to`; keep verbs such as `to
validate it`), and when borrowing only one convention from an action skill,
scope the verb (`read [<name>](...) and use its subject style`) so the agent
does not run its full workflow. Link a skill once per step or paragraph rather
than repeating its path in adjacent sentences. For cross-skill handoffs, name
the trigger, completed prerequisites, and exact resume step; preserve
direct-invocation behavior.
