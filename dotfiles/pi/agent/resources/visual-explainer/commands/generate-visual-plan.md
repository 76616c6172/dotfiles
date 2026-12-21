---
description: Generate a clean HTML implementation plan
---
Generate a single self-contained HTML implementation plan for the request.

Data gathering:
1. Parse the feature/request into problem, desired behavior, constraints, and non-goals.
2. Read relevant code to identify files, patterns, extension points, tests, and APIs.
3. Search for similar existing features or prior art.
4. Verify each planned file/function/type against the current codebase.

Design before writing:
- Define the state changes.
- Define commands/functions/API changes.
- Identify integration points.
- Walk through edge cases and failure modes.
- List tests to add or update.

Page structure:
1. Problem and desired behavior.
2. Proposed shape — prose first; full-size inline Mermaid state/flow only if it clarifies.
3. File-by-file plan.
4. Key snippets or signatures, not full files.
5. Edge cases and tests.
6. Implementation notes and risks.

Style:
- Minimal nox-oscura technical article with system fonts.
- Keep the prose column centered; use a left-rail TOC for 4+ sections.
- Use tables for files/tests/edge cases.
- Use quiet callouts for warnings and invariants.
- Use C4-ish flow/context diagrams only when they clarify the plan; render them inline, centered, big/full-width, and without zoom/pan/open controls. Mermaid SVGs must fill the diagram block. No UML.
- No cute UI, decorative hero image, dashboard styling, gradients, or emoji icons.

Write to `~/.agent/diagrams/` and open in browser.

Request: $ARGUMENTS
