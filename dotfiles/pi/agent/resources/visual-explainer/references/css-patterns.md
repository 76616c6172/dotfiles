# Technical Post CSS Patterns

Use these patterns for `/viz` pages. The target is a quiet technical article: readable prose, accurate structure, restrained diagrams, and no decorative UI noise.

## Base Document

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page title</title>
<style>
:root {
  color-scheme: dark;

  /* Based on nox-oscura, muted for long-form reading. */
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

  --font-body: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-mono: ui-monospace, "SFMono-Regular", "Cascadia Code", "JetBrains Mono", Consolas, monospace;
}

* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font: 16px/1.72 var(--font-body);
  text-rendering: optimizeLegibility;
}

a { color: var(--link); text-decoration-thickness: 1px; text-underline-offset: 0.18em; }
a:hover { color: var(--text); }

.page {
  display: grid;
  grid-template-columns: minmax(160px, 220px) minmax(0, 760px) minmax(160px, 220px);
  column-gap: clamp(24px, 4vw, 56px);
  max-width: 1300px;
  margin: 0 auto;
  padding: 56px 28px 96px;
}

main {
  grid-column: 2;
  min-width: 0;
}

header { margin-bottom: 44px; }
.eyebrow {
  margin: 0 0 12px;
  color: var(--text-dim);
  font: 700 12px/1.4 var(--font-mono);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
h1 {
  margin: 0;
  max-width: 760px;
  color: var(--text);
  font-size: clamp(34px, 5vw, 54px);
  line-height: 1.08;
  letter-spacing: -0.035em;
  font-weight: 650;
}
.lede {
  margin: 22px 0 0;
  max-width: 70ch;
  color: var(--text-muted);
  font-size: clamp(18px, 2vw, 21px);
  line-height: 1.6;
}

section { padding: 34px 0; border-top: 1px solid var(--border-soft); }
h2 {
  margin: 0 0 18px;
  color: var(--text);
  font-size: clamp(24px, 3vw, 33px);
  line-height: 1.16;
  letter-spacing: -0.025em;
  font-weight: 650;
}
h3 {
  margin: 28px 0 10px;
  color: var(--text);
  font: 650 15px/1.45 var(--font-body);
}
p, ul, ol { max-width: 72ch; margin: 0 0 18px; }
li { margin: 6px 0; }
small, .muted { color: var(--text-muted); }

code {
  padding: 0.1em 0.3em;
  border: 1px solid var(--border-soft);
  border-radius: 4px;
  background: var(--code-bg);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 0.88em;
}
pre {
  overflow: auto;
  margin: 18px 0;
  padding: 16px 18px;
  border: 1px solid var(--border-soft);
  border-radius: 8px;
  background: var(--code-bg);
  color: var(--text);
  font: 13px/1.6 var(--font-mono);
  white-space: pre-wrap;
  overflow-wrap: break-word;
}
pre code { padding: 0; border: 0; background: transparent; }

@media (max-width: 1040px) {
  .page {
    display: block;
    max-width: 820px;
    padding: 28px 20px 72px;
  }
  header { margin-top: 28px; }
}
</style>
</head>
<body>
  <div class="page">
    <nav class="toc" aria-label="Table of contents"></nav>
    <main></main>
  </div>
</body>
</html>
```

## Left Table of Contents

The article column should remain visually centered. Put the TOC in the left rail and keep an empty right rail by using the three-column `.page` grid above. Do not let the TOC become part of the article width.

Use a TOC for four or more sections. Keep labels short and literal.

```css
.toc {
  grid-column: 1;
  position: sticky;
  top: 32px;
  align-self: start;
  max-height: calc(100dvh - 64px);
  overflow: auto;
  padding: 4px 0;
  font-family: var(--font-body);
}
.toc__label {
  margin: 0 0 12px;
  color: var(--text-dim);
  font: 700 11px/1.4 var(--font-mono);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.toc a {
  display: block;
  padding: 6px 0 6px 12px;
  border-left: 1px solid var(--border-soft);
  color: var(--text-dim);
  text-decoration: none;
  font-size: 13px;
  line-height: 1.35;
}
.toc a:hover { color: var(--text-muted); }
.toc a.active {
  color: var(--text);
  border-left-color: var(--accent);
}

@media (max-width: 1040px) {
  .toc {
    position: sticky;
    top: 0;
    z-index: 10;
    display: flex;
    gap: 14px;
    max-height: none;
    margin: 0 -20px 28px;
    padding: 10px 20px;
    overflow-x: auto;
    background: color-mix(in srgb, var(--bg) 94%, transparent);
    border-bottom: 1px solid var(--border-soft);
  }
  .toc__label { display: none; }
  .toc a {
    flex: 0 0 auto;
    border-left: 0;
    padding: 4px 0;
    white-space: nowrap;
  }
}
```

## Tables

Use real tables for comparisons, audits, file maps, risks, and small metrics. Do not turn metrics into KPI cards.

```css
.table-wrap {
  overflow-x: auto;
  margin: 20px 0;
  border: 1px solid var(--border-soft);
  border-radius: 8px;
}
table {
  width: 100%;
  border-collapse: collapse;
  min-width: 640px;
  font: 13px/1.55 var(--font-body);
}
th, td {
  padding: 10px 12px;
  border-bottom: 1px solid var(--border-soft);
  text-align: left;
  vertical-align: top;
}
th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--surface-2);
  color: var(--text);
  font: 700 11px/1.4 var(--font-mono);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
tr:last-child td { border-bottom: 0; }
td { color: var(--text-muted); }
td strong { color: var(--text); }
.num { text-align: right; font-variant-numeric: tabular-nums; }
.status { font: 700 11px/1 var(--font-mono); text-transform: uppercase; letter-spacing: 0.04em; }
.status.good { color: var(--good); }
.status.warn { color: var(--warn); }
.status.bad { color: var(--bad); }
```

## Cards and Callouts

Use sparingly. Cards are for grouping related facts, not decoration.

```css
.card {
  margin: 18px 0;
  padding: 16px 18px;
  border: 1px solid var(--border-soft);
  border-radius: 8px;
  background: var(--surface);
}
.card > :last-child { margin-bottom: 0; }

.callout {
  margin: 20px 0;
  padding: 15px 17px;
  border-left: 2px solid var(--accent);
  background: var(--surface);
  color: var(--text-muted);
}
.callout strong { color: var(--text); }
.callout--good { border-left-color: var(--good); }
.callout--warn { border-left-color: var(--warn); }
.callout--bad { border-left-color: var(--bad); }
```

## C4-ish Architecture Diagrams

Use C4 ideas without UML notation. Show only the level that answers the question:

- **Context:** people, external systems, and the system under discussion.
- **Containers:** processes, services, databases, CLIs, queues, browser pages, or deployable/runtime units.
- **Components:** important modules inside one container when code structure matters.

Prefer simple Mermaid `flowchart` diagrams with `subgraph` boundaries. Label arrows with protocols, commands, events, or data shape. Avoid class diagrams, inheritance arrows, UML stereotypes, swimlane theater, and every-file module maps.

```mermaid
flowchart LR
  user[User] -->|command| cli[CLI]
  cli -->|reads/writes| repo[(Repository)]

  subgraph local[Local machine]
    cli --> session[Session]
    session --> page[Generated HTML]
  end
```

## Inline Mermaid Diagrams

Mermaid diagrams should sit directly in the article flow at big readable page scale. The `.diagram` block should span most of the browser page, and the generated SVG must fill it with `width: 100% !important`; do not leave Mermaid at its tiny intrinsic SVG size. Do not put diagrams in their own boxed widget, clipped viewport, toolbar, zoom controls, pan/drag surface, or “open” popout. If a diagram would need controls to be legible, simplify it, split it, wrap labels, or change direction instead.

```html
<div class="diagram">
  <pre class="mermaid">
flowchart TD
  A[Start] --> B[Finish]
  </pre>
</div>
```

```css
.diagram {
  margin: 34px 50%;
  width: min(100vw - 32px, 1280px);
  transform: translateX(-50%);
}
.diagram .mermaid {
  width: 100%;
  margin: 0;
  padding: 0;
  background: transparent;
  border: 0;
  text-align: center;
}
.diagram .mermaid svg {
  display: block;
  width: 100% !important;
  max-width: none !important;
  height: auto !important;
}

@media (max-width: 760px) {
  .diagram { width: calc(100vw - 32px); }
}
```

This is intentionally just layout CSS. There is no diagram interaction script.

## Small Stats

Use this only when the exact numbers are useful. Prefer a table when the numbers need evidence or explanation.

```css
.stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 1px;
  margin: 22px 0;
  border: 1px solid var(--border-soft);
  background: var(--border-soft);
}
.stat { padding: 14px 16px; background: var(--surface); }
.stat b { display: block; color: var(--text); font: 22px/1.1 var(--font-mono); }
.stat span { color: var(--text-dim); font: 12px/1.4 var(--font-body); }
```

## Details Blocks

Use for long reference material that would interrupt the article.

```css
details {
  margin: 16px 0;
  border: 1px solid var(--border-soft);
  border-radius: 8px;
  background: var(--surface);
}
summary {
  cursor: pointer;
  padding: 12px 16px;
  color: var(--text);
  font: 650 13px/1.4 var(--font-body);
}
details > div { padding: 0 16px 16px; color: var(--text-muted); }
```

## Avoid

- Cute UI: emoji labels, mascots, stickers, novelty section names, fake browser chrome, or whimsical decoration.
- Loud palettes: neon, saturated purple/indigo SaaS gradients, animated glows, glassmorphism, or rainbow semantics.
- Dashboard defaults: KPI tiles, dense card grids, fake product screenshots, and centered marketing heroes.
- Decorative motion: pulse, float, shimmer, count-up, parallax, or animated backgrounds.
- Typography as branding: no external display fonts; use system fonts and let content carry the page.
