---
name: visual-explainer
description: Generate clean, self-contained HTML technical posts for systems, code changes, plans, recaps, diagrams, and structured data. Use only when explicitly invoked by /viz or when a loaded /viz command template asks for it.
license: MIT
compatibility: Requires a browser to view generated HTML files. Mermaid and Chart.js may be loaded from CDN when needed.
metadata:
  author: nicobailon, adapted locally for nox
  version: "0.8.0-nox-technical"
---

# Visual Explainer

Generate one self-contained HTML document that explains the requested work clearly. The result should read like a careful technical post: accurate, restrained, and useful for re-entry into the work. It should not look like a dashboard, app mockup, landing page, pitch deck, design-system demo, or cute infographic.

## Default Intent

When `/viz` is invoked without extra arguments, interpret the request as:

> Present your work as a well-written single-page HTML technical post using the visual-explainer context.

Use the forked session history and the current project state to infer what "your work" means. If it is still ambiguous, choose the most recent task or code changes in the session and state that scope plainly in the page intro.

## Workflow

1. **Load context**
   - Read this file fully.
   - Read the selected command template in `commands/`.
   - Read `references/css-patterns.md`, `references/responsive-nav.md`, and `references/libraries.md`.
   - Read one relevant template from `templates/` before writing HTML.

2. **Gather facts**
   - Inspect the code, diff, plan, session context, or files needed to support the page.
   - Verify names, paths, counts, and behavior before presenting them.
   - If a claim is uncertain, say so. Do not invent precision.

3. **Structure the page**
   - Prefer a concise technical article with sections and real prose.
   - Use a left table of contents for 4+ sections. Keep it in the left rail so the article column remains centered.
   - Use diagrams, graphs, tables, and callouts only when they make the explanation easier to understand.
   - Render diagrams inline at readable full size, centered in the page flow. Do not put diagrams in boxed widgets or add zoom/pan/open controls.
   - Keep the main content readable in a single column. Avoid sprawling grids.

4. **Write the HTML**
   - Output to `~/.agent/diagrams/` with a descriptive kebab-case filename.
   - Use inline CSS and JS. External dependencies are limited to Mermaid, Chart.js, and optional fonts via CDN, though local system fonts are preferred.
   - Open the file in the browser when possible (`xdg-open` on Linux, `open` on macOS).
   - Tell the user the final path.

## Visual Direction

The local style is minimal, dark, and technical, based on `~/.pi/agent/themes/nox-oscura.json`. Think of a polished engineering note or technical blog post, not a web app.

### Do

- Use a quiet nox-oscura-derived dark palette, soft borders, off-white text, and one restrained neutral accent.
- Use system sans-serif fonts for prose and headings; use monospace only for code, paths, commands, and labels.
- Use generous line-height and a narrow prose measure.
- Favor readable prose, simple tables, compact code snippets, and diagrams that are large enough to read inline without interaction.
- Let the document breathe. Empty space is better than ornament.
- Use the left TOC for navigability on longer pages; keep the article column centered.
- Make technical details copyable: real `<table>`, real `<code>`, real headings.

### Do Not

- No cute UI: emoji section icons, mascots, whimsical labels, stickers, fake app chrome, or novelty decoration.
- No neon, saturated purple/indigo SaaS palettes, gradient meshes, glassmorphism, glowing cards, animated KPI tiles, or "modern web app" polish.
- No giant hero dashboards unless the data truly needs it.
- No AI-generated decorative images unless the user explicitly asks.
- No gratuitous animation. At most use small hover states and instant navigation highlighting.
- No external display fonts or Inter-as-branding. System fonts are the default.

## Palette

Use this as the default palette unless the request demands something else. It is derived from `nox-oscura` and muted for long-form reading:

```css
:root {
  color-scheme: dark;
  --bg: #131419;
  --surface: #171920;
  --surface-2: #1b1d24;
  --surface-3: #20232b;
  --border: #32333b;
  --border-soft: #252832;
  --text: #e6e6e6;
  --text-muted: #b7bdc8;
  --text-dim: #7a7f92;
  --accent: #7a7f92;
  --accent-strong: #a7adbd;
  --link: #a7c7ee;
  --good: #4ebe96;
  --warn: #d9d99a;
  --bad: #d84f68;
  --code-bg: #101116;
}
```

Semantic colors are for meaning, not decoration. If a page does not need success/warn/error state, do not use them.

## Typography

Default to local/system fonts:

```css
--font-body: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
--font-mono: ui-monospace, "SFMono-Regular", "Cascadia Code", "JetBrains Mono", Consolas, monospace;
```

Use body-sized prose, not marketing hero type. Headings should be clear and hierarchical, not theatrical.

## Layout

Use the three-column page grid from `references/css-patterns.md`:

```css
.page {
  display: grid;
  grid-template-columns: minmax(160px, 220px) minmax(0, 760px) minmax(160px, 220px);
  column-gap: clamp(24px, 4vw, 56px);
  max-width: 1300px;
  margin: 0 auto;
  padding: 56px 28px 96px;
}
main { grid-column: 2; }
.toc { grid-column: 1; }
```

The empty right column balances the left TOC so the article text stays centered and readable.

## Choosing Representations

| Content | Preferred treatment |
|---|---|
| Narrative explanation | Prose sections with short paragraphs |
| Architecture overview | Full-size inline C4-ish context/container/component sketch plus prose |
| Flow / sequence / state | Full-size inline Mermaid diagram with restrained theme variables |
| Comparisons / audits | Semantic HTML table |
| Code changes | Short snippets with surrounding explanation |
| Risks / gotchas | Quiet callout blocks |
| Metrics | Small table or one plain graph when shape matters; no KPI cards |
| Quantitative trends | Simple Chart.js chart only when a graph is clearer than a table |

## C4-ish Architecture Rules

Use C4 ideas without UML ceremony:

- **Context:** people, external systems, and the system under discussion.
- **Containers:** runtime/deployable units such as CLI processes, services, databases, queues, browser pages, workers, or scripts.
- **Components:** important modules inside one container when code structure matters.

Rules:

- Prefer Mermaid `flowchart` with `subgraph` boundaries.
- Label arrows with commands, data shape, protocols, or events.
- Keep diagrams scoped. Use 5–10 nodes when possible, but render them large enough to read without zooming.
- Do not use UML class diagrams, inheritance arrows, stereotypes, over-modeled sequence charts, or every-file dependency maps unless explicitly requested.
- Pair each diagram with prose explaining the non-obvious edge or tradeoff.

## Mermaid Rules

- Use Mermaid only when topology matters.
- Keep diagrams focused. Prefer 5–10 nodes, and simplify or split the diagram if it would need controls to be readable.
- Render Mermaid diagrams inline in the article flow with a wide, centered `.diagram` block, and force the rendered SVG to fill that block (`width: 100% !important`).
- Do not use diagram shells, toolbars, zoom buttons, pan/drag viewports, open buttons, clipped boxes, or fake app chrome around diagrams.
- Let the browser page scroll normally. A reader should be able to read diagrams by scrolling down the page, not by interacting with a widget. Diagrams must not render as small intrinsic-size SVGs.
- Match Mermaid colors to the page palette.
- Prefer `flowchart TD` for complex diagrams and `flowchart LR` for context diagrams.

## Quality Checks

Before delivering:

- The page reads well without the diagrams.
- The diagram/table/graph makes the explanation clearer, not louder.
- Diagrams are centered, inline, and readable at page scale without zoom/pan/open controls.
- No content overflows on narrow screens.
- The article column is centered; the TOC stays in the left rail on wide screens.
- The left TOC works and highlights sections if included.
- Claims are sourced from files, git output, command output, or stated uncertainty.
- The HTML opens cleanly in a browser.
