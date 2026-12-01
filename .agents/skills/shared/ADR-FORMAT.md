# ADR Format

How to decide on, write, number, and file an Architecture Decision Record, so
every ADR reads the same whichever skill wrote it.

**When to write one.** All three must hold:

1. **Hard to reverse:** changing the decision later costs meaningfully.
2. **Surprising without context:** a future reader would ask, “Why this
   way?”
3. **A real trade-off:** genuine alternatives existed, and one was chosen for
   stated reasons.

If any fails, write nothing and say which. Decisions that usually qualify:
architectural shape, integration patterns between contexts, technology choices
with lock-in, boundary and ownership rules, deliberate deviations from the
obvious path, constraints the code can't show, and rejected options someone
would otherwise re-propose.

**Template.** Write Context and Consequences by reading and following
[voice-product](../voice-product/SKILL.md); keep the decision, options, and
constraints precise. When the source doesn't cover a section, write
`_Not specified in source._` rather than inventing it.
Use `Proposed` while the plan is tentative and `Accepted` once it's committed.

````markdown
# {Short decision title}

- **Status:** {Proposed | Accepted | Deprecated | Superseded by ADR-NNNN}
- **Date:** {date +%F}
- **Deciders:** {git config user.name}
- **Source:** {link to the plan, spec, or discussion}

## Context

{The forces: problem, constraints, and requirements that make the decision
necessary. Cite each.}

## Decision

{The choice, in active voice: "We will …".}

## Options Considered

- **{Option A (chosen)}** — {why it won}
- **{Option B}** — {why it was rejected}

## Consequences

{What gets easier, what gets harder, follow-on work, and risks.}
````

**Where it goes.** A project decision goes in `projects/<slug>/ADR-<NNNN>.md`
and in that project's README. A system-wide decision goes in
`docs/adr/ADR-<NNNN>.md`. The filename is the ID only and the title lives in
the heading, so renaming a decision never moves its file.

**When a decision changes.** The code shows what the system does; the ADR
records why. If the replacement meets the ADR threshold, write a new ADR.
Explain in Options Considered why the previous approach was dropped and link
to the old ADR. In the same change, mark the old ADR `Superseded by ADR-NNNN`,
link to the replacement, and move its registry row to Historical. If the
decision is retired without a replacement ADR, mark it `Deprecated` and
record why. Keep the old file at its original path.

**Registry.** Create `docs/adr/README.md` with the repository's first ADR.
List Proposed and Accepted ADRs under Current. List Deprecated and Superseded
ADRs under Historical, linking to the replacement where one exists.

**Selective cleanup.** Don't delete an ADR because it's old. Delete it only
if it duplicates another record or never captured a meaningful trade-off.
Before deleting, preserve any unique rationale and update local links.
Keep its ID under Historical, mark the row `Removed`, and link to the
remaining record if there is one. Include removed IDs when assigning new IDs.

```md
| ID | Summary | File |
| --- | --- | --- |
| ADR-0001 | {Concise summary} | [{Decision title}](../../projects/{project}/ADR-0001.md) |
```

## Audit and prune existing ADRs

Start read-only. Follow the repository's rules for where decisions live, what
governs, and who approves changes. Do not rename or renumber records as part
of an audit. For a large collection, inventory it first and review one
capability at a time.

1. **Inventory.** Compare the registry with the ADR files, including project
   decision records. Find references by ID, filename, and link. Note missing
   entries, pending amendments, and records cited by requirements or controls.
2. **Check what still governs.** Read each record and its amendments. Apply
   the three tests under **When to write one** to each decision, not just the
   file. Check the governing spec, design, or replacement and its approval.
   Code can show drift; it does not prove a decision was retired.
3. **Recommend an action.** Keep governing decisions. Trim repeated detail
   while keeping the rationale and pointing to its authoritative source.
   Archive retired decisions under Historical without moving the files.
   Recommend removal only under **Selective cleanup**. If authority or
   approval is unclear, keep the record and flag what needs confirmation.
4. **Report before editing.** For each record, give its status, recommendation,
   evidence, and any affected references or approval needed. Get approval for
   the proposed batch. After applying it, check the registry, links, citations,
   and any governing specs with the repository's checks.

**Numbering.** IDs are repository-wide and zero-padded.

1. **Migrate legacy files first.** Find ADRs in every `docs/adr/` and
   `projects/` folder, including completed projects. Keep `ADR-<NNNN>.md`
   files as they are. Rename a legacy numbered file such as `0001-title.md`
   to `ADR-0001.md`, keeping its ID. Give an unnumbered ADR the next unused
   ID, in repository-path order. If two files claim one ID, or you can't tell
   whether a file is an ADR, stop and ask. Update every local link, project
   READMEs, and the registry in the same change; tell the user external links
   to renamed files may break.
2. **Assign new IDs.** Use one more than the highest ID in the registry or
   files; assign IDs consecutively in source order. If registry and files
   disagree, use the highest ID and repair the registry. Never reuse a gap.
3. **Resolve collisions before merging.** IDs in an open PR are provisional.
   After updating from the target branch, if another PR merged the same ID,
   take the next free ID and update the filename, links, and registry. Once
   merged, an ID never changes.
