# Minimal Slide Patterns

Slides are optional. Generate slides only when the user explicitly asks for a slide deck or passes `--slides`.

The local style remains restrained: nox-oscura-derived dark palette, system fonts, soft borders, and no spectacle.

## Principles

- One idea per slide.
- Large readable type, but not theatrical.
- No generated imagery unless explicitly requested.
- No animated backgrounds, glowing cards, gradient title slides, emoji labels, or cute visual devices.
- Use the same palette as page output.
- For technical architecture, use C4-ish diagrams with simple boxes and labeled arrows, not UML.

## Base CSS

```css
:root {
  color-scheme: dark;
  --bg: #131419;
  --surface: #171920;
  --surface-2: #1b1d24;
  --border: #32333b;
  --border-soft: #252832;
  --text: #e6e6e6;
  --text-muted: #b7bdc8;
  --text-dim: #7a7f92;
  --accent: #7a7f92;
  --code-bg: #101116;
  --font-body: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-mono: ui-monospace, "SFMono-Regular", Consolas, monospace;
}
html { scroll-snap-type: y mandatory; }
body { margin: 0; background: var(--bg); color: var(--text); font-family: var(--font-body); }
.slide {
  min-height: 100dvh;
  scroll-snap-align: start;
  display: grid;
  align-items: center;
  padding: clamp(32px, 6vw, 80px);
  border-bottom: 1px solid var(--border-soft);
}
.slide__kicker {
  color: var(--text-dim);
  font: 700 12px/1.4 var(--font-mono);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.slide h1,
.slide h2 {
  margin: 0;
  max-width: 980px;
  font-weight: 650;
  letter-spacing: -0.035em;
  line-height: 1.05;
}
.slide h1 { font-size: clamp(44px, 8vw, 88px); }
.slide h2 { font-size: clamp(34px, 5vw, 62px); }
.slide p { max-width: 820px; color: var(--text-muted); font-size: clamp(20px, 2.2vw, 28px); line-height: 1.5; }
.slide pre { font-size: clamp(13px, 1.4vw, 17px); }
.diagram { margin: 34px 0; width: 100%; }
.diagram .mermaid { width: 100%; margin: 0; padding: 0; background: transparent; border: 0; text-align: center; }
.diagram .mermaid svg { display: block; width: 100% !important; max-width: none !important; height: auto !important; }
```

## Layouts

- **Title:** kicker, title, one paragraph.
- **Section:** short title only.
- **Content:** title plus 3–5 bullets or paragraphs.
- **Split:** text on one side, diagram/table/snippet on the other.
- **Diagram:** title above a large inline Mermaid diagram, centered on the slide with no shell controls.
- **Table:** compact table, no more than 8 rows per slide.
- **Code:** one focused snippet, max ~18 lines.

## Navigation

Keep browser scrolling. Optional fixed progress is enough:

```css
.progress {
  position: fixed;
  top: 0; left: 0; height: 2px;
  width: var(--progress, 0%);
  background: var(--accent);
  z-index: 10;
}
```

```js
addEventListener('scroll', function () {
  var max = document.documentElement.scrollHeight - innerHeight;
  document.documentElement.style.setProperty('--progress', max > 0 ? (scrollY / max * 100).toFixed(1) + '%' : '0%');
}, { passive: true });
```

## Density

If a slide feels crowded, split it. Do not shrink everything until it technically fits.
