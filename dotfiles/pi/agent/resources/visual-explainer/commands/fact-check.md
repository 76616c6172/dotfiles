---
description: Verify a generated page or document against the actual codebase and correct inaccuracies
---
Verify the factual accuracy of a document and correct inaccuracies in place.

Target:
- Explicit path: verify that file.
- No path: verify the most recently modified HTML file in `~/.agent/diagrams/`.

Process:
1. Read the document.
2. Extract verifiable claims: counts, file paths, function/type names, behavior, architecture, git history.
3. Re-check each claim against source files, git output, or command output.
4. Classify claims as confirmed, corrected, or unverifiable.
5. Edit the original document directly while preserving its structure and style.
6. Add a quiet verification summary section or banner.

For HTML, match the local minimal nox-oscura technical-post style. Also normalize any diagrams to the current inline style: centered, big/full-width, Mermaid SVG fills the diagram block, no boxed shell, no toolbar, no zoom/pan/open controls. Do not otherwise redesign the page unless a factual correction requires it.

Report what was checked and what changed.

Request: $ARGUMENTS
