```bash
  omarchy-subtle-bg generate-varied-drift-deep-painterly-subtle 25 48
```

The v25 renderer reuses the cached v23 gentle GIF and applies the painterly pass;
it does not re-render the starfield unless the source GIF is missing.

Then start it:

```bash
  omarchy-subtle-bg stop
  omarchy-subtle-bg start-varied-drift-deep-painterly-subtle 25 48
```

If a partial/old painterly cache is in the way:

```bash
  rm -f ~/.cache/omarchy-subtle-bg/starfield/varied-drift-deep-painterly-subtle/*.gif*
  omarchy-subtle-bg generate-varied-drift-deep-painterly-subtle 25 48
```

Aliases also work: generate-25-varied-drift-deep-painterly-subtle /
start-25-varied-drift-deep-painterly-subtle.

Autostart is set to start-varied-drift-deep-gentle 50 48.

HTML previews:

- `dotfiles/23-varied-drift-deep-gentle.html` — current wallpaper
- `dotfiles/25-varied-drift-deep-painterly-subtle.html` — painterly overlay variant
- `dotfiles/24-varied-drift-deep-painterly.html` — vivid maximal variant
