# PR Description Rewrite

Read this before drafting a rewritten PR description.

1. **Draft** once the user selects option 2. Read
   [PR-DESCRIPTION.md](../../shared/PR-DESCRIPTION.md#body) and follow its body
   template and rules without changing the PR title unless asked:
   - **Carry over from the explanation:** Reshape `Problem`, `Solution`, useful
     `Notes`, and the diagram into `## 🔍 Problem`, `## 💡 Solution`, and
     `## Notes`. Change the diagram fence from `text` to `mermaid` so GitHub
     renders it, and drop its mermaid.live link. Drop the chat-only summary
     header and `Sources:` footer; keep helpful links inline or in `Notes` as
     GitHub-resolvable URLs.
   - **Preserve from the existing PR body:** Keep valid issue or ticket links
     (`Closes`, `Part of`, `Delivers`), required repo merge-gate checklists
     (such as one-way-door declarations), screenshots, and concise verification
     evidence in `Notes`, `Technical details`, or `Project metadata`. Drop
     filler prose and unverified claims, and do not report test runs you did
     not execute.
   Done when the draft body is written.
2. **Show** the full draft in a four-backtick Markdown block with the PR URL
   outside it. Note briefly what was preserved from or omitted from the
   existing description, ask whether to replace that PR's description with this
   exact text, and wait. After any edit, show the revised draft and ask again:
   approval covers only the latest text and destination shown. Done when the
   user explicitly approves.
3. **Update** the PR body with exactly the approved text using
   `gh pr edit <PR URL> --body-file -` or the host equivalent, and report the
   PR URL. If the update fails (for example, lacking write permission on
   someone else's PR), report the error and leave the approved Markdown
   copy-ready instead of retrying. Done when the PR URL or failure fallback is
   reported.
