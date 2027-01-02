# Git Commit Conventions

Shared safety, staging, and commit-message rules for skills that create Git
commits.

## Safety

- Never commit secrets (keys, tokens, passwords, or `.env` files).
- Read the diff and untracked files before staging; if you find a secret, stop
  and tell the user.
- Run `~/.agents/bin/agent-check --check --staged` following
  [QUALITY-CHECKS.md](QUALITY-CHECKS.md) before committing (cached by staged
  tree hash when harness pre-commit hooks also run). Fix blocking findings on
  changed lines before staging; report unavailable tools as gaps.
- Hooks always run.

## Staging

Stage by name. Never use `git add -A` or `git add .`.

## Message

The commits are the user's own: add no co-author or "generated with" trailer.
Use this shape, with type `feat`, `fix`, `docs`, `chore`, or `ci`:

```txt
<type>(<scope>): <why it matters, imperative mood>

<what changed and how it was verified>
```

The subject answers "so what?"; the diff already shows the mechanics. Describe
the diff, not the request — if they disagree, tell the user.

```txt
BAD:  fix(ratelimit): set burst to 200
GOOD: fix(ratelimit): raise burst so valid retries stop being dropped
```

## Commit

Write the message to a uniquely named temp file with the file-writing tool;
run `git commit -F <file>`. A malformed heredoc into `git commit -F -` can hang
forever. If a hook rewrites files, amend only for formatting or lint fixes;
otherwise ask.
