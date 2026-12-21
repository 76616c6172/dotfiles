# Responsive Left TOC

Use a table of contents for pages with four or more sections. It belongs in the left rail, not in the article column. The article should stay visually centered and readable.

## Markup

```html
<div class="page">
  <nav class="toc" aria-label="Table of contents">
    <div class="toc__label">Contents</div>
    <a href="#summary">Summary</a>
    <a href="#architecture">Architecture</a>
    <a href="#risks">Risks</a>
  </nav>
  <main>
    <section id="summary">...</section>
  </main>
</div>
```

## Layout Rule

Use the three-column `.page` grid from `references/css-patterns.md`:

```css
.page {
  display: grid;
  grid-template-columns: minmax(160px, 220px) minmax(0, 760px) minmax(160px, 220px);
  column-gap: clamp(24px, 4vw, 56px);
  max-width: 1300px;
  margin: 0 auto;
  padding: 56px 28px 96px;
}
main { grid-column: 2; min-width: 0; }
```

The third column is intentionally empty. It balances the left TOC so the prose column remains centered.

## CSS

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
  .page {
    display: block;
    max-width: 820px;
    padding: 28px 20px 72px;
  }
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

## Active Section Script

```html
<script>
(function () {
  var links = Array.from(document.querySelectorAll('.toc a[href^="#"]'));
  if (!links.length) return;
  var byId = new Map(links.map(function (a) { return [a.getAttribute('href').slice(1), a]; }));
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      links.forEach(function (a) { a.classList.remove('active'); });
      var link = byId.get(entry.target.id);
      if (link) link.classList.add('active');
    });
  }, { rootMargin: '-20% 0px -70% 0px', threshold: 0 });
  document.querySelectorAll('main section[id]').forEach(function (section) { observer.observe(section); });
})();
</script>
```

## Rules

- Skip the TOC for fewer than four sections.
- Keep labels short and literal.
- Do not add icons, badges, or decorative counters.
- On narrower screens, make the TOC a horizontal sticky bar.
