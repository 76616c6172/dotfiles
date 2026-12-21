---
description: Generate a clean HTML review of a plan against the current codebase
---
Generate a single self-contained HTML plan review.

Inputs:
- First argument: plan/spec/RFC path when provided.
- Remaining request text: scope notes or target codebase. Default codebase is the current working directory.

Data gathering:
1. Read the plan in full.
2. Extract proposed changes, referenced files, assumptions, non-goals, and rejected alternatives.
3. Read every referenced current file, plus importers/dependents where relevant.
4. Verify whether the plan's description of current behavior matches the code.
5. Build a compact fact sheet with sources for every concrete claim.

Page structure:
1. Plan summary — problem, proposed approach, and core tradeoff.
2. Current vs planned shape — prose plus focused full-size inline diagrams only if helpful.
3. Change breakdown — table or short sections mapping current state to proposed state.
4. Gaps and risks — assumptions, missing files, ordering risks, rollback notes.
5. Questions before implementation.

Style:
- Minimal nox-oscura technical article with system fonts.
- Keep the prose column centered; include a left-rail TOC if 4+ sections.
- No dashboard treatment, cute UI, gradients, or emoji icons; use quiet tables/callouts.
- Keep diagrams focused and comparable; render them inline, centered, big/full-width, and readable without controls. Mermaid SVGs must fill the diagram block.
- Use C4-ish context/container/component sketches when helpful; no UML.

Write to `~/.agent/diagrams/` and open in browser.

Request: $ARGUMENTS
