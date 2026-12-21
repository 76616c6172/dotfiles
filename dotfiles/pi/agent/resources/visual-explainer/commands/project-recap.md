---
description: Generate a clean HTML project recap and re-entry document
---
Generate a single self-contained HTML project recap.

Time window:
- Parse shorthand like `2w`, `30d`, `3m` when present.
- Default window: 2 weeks.
- If the request is not a time window, treat it as context and keep the default window.

Data gathering:
1. Read project identity files: README, changelog, package manifest, top-level structure.
2. Inspect recent activity: `git log --oneline --since`, `git log --stat --since`, `git status`.
3. Read recently changed key files and progress/plan docs if present.
4. Extract decisions and rationale from commits, plans, docs, and session context.
5. Verify concrete claims before presenting them.

Page structure:
1. Project identity — what this project is right now.
2. Architecture snapshot — focused full-size inline diagram only if useful.
3. Recent activity — grouped by theme, not raw log dump.
4. Decision log — what was decided and why.
5. Mental model essentials — invariants, coupling, gotchas.
6. Cognitive debt and next steps.

Style:
- Minimal nox-oscura technical article with system fonts and left-rail TOC.
- Keep the prose column centered and readable.
- No generated images, cute UI, dashboard styling, gradients, or emoji icons.
- Use small tables for counts and file lists.
- Use C4-ish diagrams only for useful architecture snapshots; center them inline at big/full-width readable size, force Mermaid SVGs to fill the diagram block, and use no zoom/pan/open controls. No UML.
- Use prose for decisions and context.

Write to `~/.agent/diagrams/` and open in browser.

Request: $ARGUMENTS
