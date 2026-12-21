---
description: Generate a clean HTML diff review with verified facts and code-review notes
---
Generate a single self-contained HTML diff review.

Scope detection from the request:
- branch name: working tree vs that branch
- commit hash: that commit (`git show`)
- `HEAD`: uncommitted and staged changes
- PR number: use `gh pr diff` when available
- range: compare the two refs
- no explicit ref: default to `main`

Data gathering:
1. Run `git diff --stat`, `git diff --name-status`, and relevant `git diff`/`git show` commands for the scope.
2. Read changed files and enough surrounding code to verify behavior.
3. Check tests/docs/changelog only when relevant to the change.
4. Build a compact fact sheet: files, line counts, public symbols, behavior claims, and sources.

Page structure:
1. Summary — what changed and why it matters.
2. Scope — small table of files, additions/deletions, and categories.
3. Architecture / flow — only if topology changed; use a focused full-size inline Mermaid diagram.
4. Review notes — Good / Bad / Ugly / Questions, with file references.
5. Re-entry notes — invariants, non-obvious coupling, gotchas, and follow-ups.

Style:
- Minimal nox-oscura technical article with system fonts.
- Keep the prose column centered; include a left-rail TOC if 4+ sections.
- Use red/green/amber only as quiet semantic accents, not as visual theme.
- Prefer tables and prose over KPI dashboards.
- Use a focused C4-ish inline diagram only if topology changed; center it, render it big/full-width, force the SVG to fill the diagram block, and do not add zoom/pan/open controls. No UML.

Write to `~/.agent/diagrams/` and open in browser.

Request: $ARGUMENTS
