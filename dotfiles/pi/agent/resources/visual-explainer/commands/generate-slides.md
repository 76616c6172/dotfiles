---
description: Generate a restrained HTML slide deck
---
Generate a self-contained HTML slide deck only because the user explicitly requested slides.

Before writing, read:
- `references/slide-patterns.md`
- `references/css-patterns.md`
- `templates/slide-deck.html`

Deck rules:
- One idea per slide.
- Quiet nox-oscura style, same palette and system fonts as normal `/viz` pages.
- No generated imagery, gradient spectacle, cute UI, emoji icons, or decorative animation unless explicitly requested.
- Use C4-ish diagrams for architecture when helpful; center them inline at full readable size with no shell controls. No UML.
- Use scroll snapping and simple browser navigation.
- Split crowded slides instead of shrinking text.

Data gathering:
1. Understand the topic and collect facts.
2. Plan the slide sequence before writing HTML.
3. Preserve important details; add slides rather than dropping coverage.

Write to `~/.agent/diagrams/` and open in browser.

Request: $ARGUMENTS
