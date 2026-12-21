# Rubin Presence · v26

Browser prototype: [`../26-varied-drift-rubin-presence.html`](../26-varied-drift-rubin-presence.html).
Open directly from disk, or follow its link in the [archived Wallpaper Atlas](../../index.html). Run examples below from `deprecated/`.
It branches from v23 Gentle Drift, without changing v23 or desktop autostart.
There is **no v26 offline wallpaper renderer yet**; approve the look before
porting this pass to the cached-frame / awww pipeline.

## Look and controls

The supplied image is already ASCII art. Its dark ink becomes transparent
champagne light, with feathered shoulders and no paper rectangle. Four
precomputed glyph groups fade at slightly different times, plus 240 small
star anchors. Foreground stars and the existing v23 refraction pass help the
figure sit inside the field rather than on top of it.

- 96-second cycle: first glyphs begin at 3 seconds, all groups reach full
  presence around 25 seconds, and the figure is gone by 58 seconds.
- **P / Hold presence**: hold the peak for tuning; toggle again for the cycle.
- **Presence slider**: opacity, initially 30%; zero hides the portrait.
- **Space / Pause**: pause or resume the scene.
- **H / ?**: hide / restore controls.
- Reduced-motion preference starts paused with the portrait visible.
- `?still=1` also starts paused at peak presence for inspection.

Portrait timing, scale, position and default strength are in
[`rubin-presence.js`](rubin-presence.js). If changing the default strength,
also update the initial slider/output values in the HTML. The v23 starfield
retains its original tuning; this is a visual prototype, not a claim of a
low-power browser wallpaper. The added pass uses four cached image draws and
at most 240 points, with no per-frame pixel reads or text rasterization.

## Source and rebuild

The original `rick-rubin-source.webp` and derived `rubin-portrait-data.js` are intentionally not distributed. The portrait examples (v26 and v28) require local assets; use only material you have rights to use. The other examples work without them.

Browser previews and explicit GIF renders need this texture. Desktop setup uses [prerendered media](../../../dotfiles/ANIMATED_BACKGROUNDS.md). `--fetch` uses a local `rick-rubin-source.webp` if present, otherwise it fetches the original from `pbs.twimg.com` in memory. It verifies the expected SHA-256 before decoding and writes only the ignored texture. Without `--fetch`, the builder requires a local input and does not check it against the original.

```bash
uv run dotfiles/wallpaper-assets/build-rubin-portrait.py --fetch
```

Requires `uv`; Pillow is resolved through the script's inline dependencies.
The generated `rubin-portrait-data.js` contains transparent PNG data URLs so
local-file previews remain canvas-origin-clean for the WebGL post-pass.
Normal viewing needs only a browser, with no network access or Python setup.
