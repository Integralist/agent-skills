---
name: is-it-safe
description: >-
  Assess whether a branch, commit, range, or pull request is safe to merge and
  deploy across runtime, rollout, verification, and scope risks. Use when the
  user asks if changes are safe to commit, merge, or deploy, or when
  code-review runs an adversarial safety pass.
argument-hint: "[--target=<pr-url|#number|commit|ref>] [steering]"
metadata:
  model-tier: complex
---

Determine whether committing, merging, and deploying these exact changes is
safe—without needing a full code review. Trace every distinct, evidence-backed
material risk across four lenses: runtime and data, deploy and rollout, specs,
tests, and CI, and scope and trust boundaries.

**Read-only.** Change, approve, commit, push, or merge nothing; post a PR
comment only after approval in step 6. Judge merge and deploy risk, not code
style, design, or maintainability. A test gap isn't proof of a runtime defect;
passing CI isn't proof of safety. State your evidence.

**Subagent mode.** When invoked inside a subagent (such as from
[code-review](../code-review/SKILL.md)), keep disproof inline with no nested
subagents, skip step 6, and skip checks the caller already owns (spec,
spec-audit, and acceptance-test gates and PR CI status).

Read [INVESTIGATION.md](references/INVESTIGATION.md) for target resolution, the
four lenses, multi-risk tracing, and disproof. Read
[REPORT.md](references/REPORT.md) for verdicts, report format, and PR-comment
attribution.

1. **Start the clock.** Record `date +%s` now and just before reporting.
   Report elapsed time for every outcome, including `UNKNOWN` and “nothing
   pending.” If no reliable clock is available, say so; don't estimate.
2. **Resolve the target.** Follow INVESTIGATION.md for the supplied `--target`
   (or default to pending local changes). Keep committed and worktree changes
   distinct. For PRs, also check CI status. If nothing is pending, say so and
   ask for a commit, range, or PR; never assume the latest commit.
3. **Triage across all four lenses.** Read the full diff, intent, and
   changed-file surfaces to list every distinct material risk—runtime/data,
   deploy/rollout, specs/tests/CI, and scope/trust boundaries—before tracing
   callers.
4. **Trace and try to disprove each candidate.** Trace up to five independent
   material risks worst-first as trigger → changed behaviour → affected
   system/users → consequence, with blast radius, safeguards, and rollback
   limits. Test the Activation and Practicality gates for runtime/deploy risks,
   and apply the spec and acceptance-test gates from INVESTIGATION.md. If a
   candidate is refuted, continue to the next rather than stopping early. Run
   tests only in an evidenced disposable sandbox isolated from host files,
   credentials, and production. For a blocking cross-module path, use at most
   one independent read-only refuter as INVESTIGATION.md describes.
5. **Report.** Follow REPORT.md, verdict first, with plain-English newcomer
   context and scannable bullets. List every confirmed material risk
   worst-first, summarise verification and spec status, note what wasn't
   checked, and keep unknowns separate.
6. **Offer a PR comment.** For a PR, ask “💬 Should I post a review comment to
   the PR?” Post nothing unless the user says yes. Then post one top-level
   comment, not inline, starting with REPORT.md's mandatory `🤖` attribution
   line (including on revised verdicts or follow-up drafts) followed by the
   matching report format without Model and Elapsed. If the PR can't be
   reached or posting fails, say so.
