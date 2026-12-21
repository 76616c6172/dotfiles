---
description: Generate a clean standalone HTML explanation page
---
Generate a single self-contained HTML page for the request.

Use the visual-explainer workflow and local technical-post style:
- nox-oscura-derived dark palette, muted borders, system fonts
- centered prose column with left-rail TOC for 4+ sections
- prose first; diagrams, graphs, and tables only where useful
- C4-ish architecture sketches when explaining systems; no UML ceremony
- diagrams inline, big/full-width, centered, and readable without zoom/pan/open controls; Mermaid SVGs must fill the diagram block
- no cute UI, SaaS dashboard styling, emoji icons, neon, gradients, generated images, or decorative animation

Data gathering:
1. Understand the subject and scope.
2. Verify concrete claims from files, git output, or command output when the request touches a codebase.
3. Choose the clearest useful representation: prose, table, full-size inline Mermaid diagram, plain graph, or code snippet.

Before writing, read:
- `references/css-patterns.md`
- `references/responsive-nav.md`
- `references/libraries.md`
- one relevant template from `templates/`

Write to `~/.agent/diagrams/` and open in the browser.

Request: $ARGUMENTS
