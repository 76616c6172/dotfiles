# Libraries

Use libraries only when they make the explanation clearer. The default `/viz` output is static HTML and CSS.

## Mermaid

Use Mermaid for topology: C4-ish context/container/component sketches, flows, state, compact sequence diagrams, and data relationships. Do not use Mermaid to decorate an article.

```html
<script type="module">
import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';

mermaid.initialize({
  startOnLoad: true,
  theme: 'base',
  securityLevel: 'loose',
  themeVariables: {
    background: '#171920',
    mainBkg: '#171920',
    primaryColor: '#1b1d24',
    primaryBorderColor: '#46474f',
    primaryTextColor: '#e6e6e6',
    secondaryColor: '#171920',
    secondaryBorderColor: '#32333b',
    secondaryTextColor: '#b7bdc8',
    tertiaryColor: '#101116',
    tertiaryBorderColor: '#32333b',
    tertiaryTextColor: '#e6e6e6',
    lineColor: '#7a7f92',
    textColor: '#e6e6e6',
    fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    fontSize: '14px',
    noteBkgColor: '#1b1d24',
    noteTextColor: '#e6e6e6',
    noteBorderColor: '#46474f'
  }
});
</script>
```

Helpful CSS overrides:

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
.mermaid .node rect,
.mermaid .node polygon,
.mermaid .node circle,
.mermaid .node ellipse {
  stroke-width: 1px !important;
}
.mermaid .edgeLabel,
.mermaid .edgeLabel p {
  color: var(--text-muted) !important;
  background: var(--surface) !important;
}
```

Rules:

- Render diagrams inline, centered, and readable at page scale. Force Mermaid SVGs to fill the wide diagram block with `width: 100% !important`; never leave a tiny intrinsic-size SVG. Do not add outer boxes, toolbars, zoom buttons, pan/drag viewports, or open controls.
- Keep diagrams focused: 5–10 nodes is ideal.
- Prefer `flowchart TD` or `flowchart LR` for architecture; use `subgraph` for boundaries.
- Use C4 language informally: context, container, component. Avoid UML class diagrams and inheritance notation.
- Label important arrows with commands, data, protocols, or events.
- Use `<br/>` in quoted labels for line breaks.
- Do not define a page-level `.node` CSS class; it collides with Mermaid internals.
- If there are 15+ concepts, make a focused overview diagram and move details into prose/tables.

## Chart.js

Use Chart.js only for real quantitative data where a graph communicates shape better than a table. For audits, comparisons, and exact values, use a table.

```html
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js"></script>
```

Keep charts plain:

```js
new Chart(canvas, {
  type: 'bar',
  data,
  options: {
    responsive: true,
    plugins: {
      legend: { labels: { color: '#b7bdc8' } },
      tooltip: { backgroundColor: '#1b1d24', borderColor: '#32333b', borderWidth: 1 }
    },
    scales: {
      x: { ticks: { color: '#b7bdc8' }, grid: { color: 'rgba(230,230,230,0.06)' } },
      y: { ticks: { color: '#b7bdc8' }, grid: { color: 'rgba(230,230,230,0.06)' } }
    }
  }
});
```

Use no more than one saturated dataset color by default. Prefer `#7a7f92`, `#5c6974`, and restrained semantic colors only when meaning demands it.

## Fonts

Prefer system fonts. Do not load external display fonts by default.

Default stack:

```css
--font-body: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
--font-mono: ui-monospace, "SFMono-Regular", "Cascadia Code", "JetBrains Mono", Consolas, monospace;
```

Keep typography utilitarian. No Inter-as-branding, novelty fonts, large decorative type treatments, or font pairing as a visual gimmick.

## Generated Images

Do not generate AI images by default. Use them only when the user explicitly asks for illustration or when a slide deck specifically requires imagery.
