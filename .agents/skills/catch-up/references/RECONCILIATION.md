# Local Work Reconciliation and Briefing Format

Read this reference when reconciling local Git state against team progress or
formatting the final catch-up briefing.

## Reconciling local Git state

1. **Inventory local work.** Inspect all local branches, sibling worktrees,
   stashes, and uncommitted changes:

   ```bash
   git for-each-ref --sort=-committerdate \
     --format='%(refname:short) %(upstream:short) %(committerdate:short) %(subject)' \
     refs/heads
   git worktree list
   git stash list
   git status --short
   ```

2. **Refresh remote view (read-only on working tree).** Run `git fetch --prune`
   if runtime permissions allow it. If fetching is denied or offline, continue
   with existing remote-tracking refs and record stale refs as a coverage gap.
   Always compare against `origin/HEAD` (or verified `origin/main` /
   `origin/master`), never local `main`.

3. **Detect superseded work with three signals.** `git branch --merged` alone
   misses squash merges, cherry-picks, and tickets re-implemented on someone
   else's branch. Check all three for each relevant branch, worktree, or stash:
   - **Patch and file overlap:** Check `git cherry <base> <branch>` and compare
     changed files/hunks against commits merged to `<base>` and active remote
     branches since `--since`.
   - **Ticket and issue trail:** Extract Jira keys and GitHub issue numbers
     from the branch name, commit subjects, and linked local harness sessions.
     Check whether those tickets were reassigned, closed, superseded, or linked
     to another PR.
   - **PR activity:** List merged and open PRs touching the same packages or
     files since `--since`, and inspect diffs when overlap looks likely.

4. **Assign one verdict per local item** with concrete evidence (PR URL, commit
   SHA, or ticket key):
   - **Superseded:** Equivalent behaviour already merged or landed under
     another branch/PR; candidate to drop after user approval.
   - **Partially absorbed:** Some commits or requirements landed elsewhere;
     list what remains unique to salvage or rebase.
   - **Still needed:** No overlapping work landed; note whether it needs a
     rebase against `<base>`.
   - **Design changed / blocked:** Upstream decisions, refactors, or descoping
     invalidated the approach; cite the decision or PR.

## Briefing template

Render directly in chat (omit sections with nothing to report; write the same
Markdown to disk only when `--output` is passed):

````md
## Catch-up: <Project, PR, ticket, or thread>

- **Since:** <YYYY-MM-DD> (<explicit | inferred from ...>)
- **Seed:** <URL, key, or repo/branch>

## Where things stand

<2–3 plain-English sentences: what the project or workstream is, the biggest
change since the cutoff, and current status.>

## What changed

### Completed
- <Merged or closed work with PR/ticket link; note if deployment/verification
  status is known or unconfirmed.>

### In flight
- <Active PRs, remote branches, or open tickets with current owner and state.>

### Decisions and pivots
- <Agreed changes in direction, scope cuts, or blockers. Label unconfirmed
  proposals explicitly as proposals, not decisions.>

## Your local work

| Local item | Where you left off | Verdict | Evidence |
| --- | --- | --- | --- |
| `branch-or-stash` | <Short summary from commits/session> | <Superseded / Partially absorbed / Still needed / Design changed> | <PR, commit, or ticket link> |

## Waiting on you

- <Direct `@mentions`, PR review requests, assigned tickets, or unanswered
  emails/threads with links.>

## What to do first

1. <Highest-leverage concrete action with prerequisite or link.>
2. <Second action, if needed (keep to 1–3 items).>

## Sources and gaps

- **Checked:** <Key links, repos, channels, tickets, and local sessions.>
- **Gaps:** <Private channels, unavailable MCP servers, unfollowed links beyond
  `--depth`, or stale Git refs.>
````
