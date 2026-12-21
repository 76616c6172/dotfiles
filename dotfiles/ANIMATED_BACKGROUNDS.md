# Animated Backgrounds

This repo uses `omarchy-subtle-bg` to run low-resource animated wallpapers without breaking Omarchy's normal static wallpaper flow.

Rubin Ascension (v28):

- Source: `28-varied-drift-rubin-ascension.html` and `wallpaper-assets/`
- Renderer: `../bin/omarchy-subtle-bg-rubin.py` (uv, Chromium, ffmpeg)
- Generated cache: `~/.cache/omarchy-subtle-bg/starfield/rubin-ascension/`
- Backend: `awww` animated GIF support

`./setup --public` and `./setup` render the current wallpaper at 25 FPS for 112 seconds. Use `--skip-wallpaper` to skip generation. Neither the original artwork nor the multi-GB render goes into Git. On first generation the [texture builder](wallpaper-assets/README.md#source-and-rebuild) downloads the original WebP and checks its SHA-256 before decoding.

**HTTP 403 or offline?** From the checkout, run `git pull --ff-only` and retry just the wallpaper below. If the image host is still unavailable, transfer the original `rick-rubin-source.webp` privately from the working machine into `dotfiles/wallpaper-assets/` and retry. The builder verifies the same checksum for a local file and skips the image download. The source and generated texture are Git-ignored.

The first render can take tens of minutes. Reruns reuse the cache for the same resolution and source files. Login never downloads or renders. To retry just this step after setup (requires `chromium`, `uv`, `ffmpeg` and `awww`):

```bash
omarchy-subtle-bg generate-rubin-ascension 25 && omarchy-subtle-bg start-rubin-ascension 25
```

Hyprland starts it from `hypr/autostart.lua`:

```lua
o.launch_on_start("omarchy-subtle-bg start-rubin-ascension 25")
```

Omarchy compatibility is preserved: if a normal wallpaper is selected with `omarchy theme bg set ...` or `omarchy theme bg next`, the helper detects that the background changed and exits, re-enabling Omarchy's static background plugin.

### Omarchy 4 / Quattro note

Omarchy's shell now owns an opaque `omarchy-background` layer. That layer sits above `awww` and hides animated GIFs. `omarchy-subtle-bg` therefore:

1. Disables the `omarchy.background` shell plugin while the animation runs
2. Points `~/.local/state/omarchy/current/background` at a small first-frame JPEG preview (so transparent-bar color sampling does not decode the multi-GB GIF)
3. Still feeds the full animated GIF to `awww`
4. Re-enables `omarchy.background` on stop or when Omarchy switches wallpapers

## Available sampled wallpapers

### Layered drift

```bash
omarchy-subtle-bg generate-layered-drift 50 12
omarchy-subtle-bg start-layered-drift 50 12
```

### Varied drift

Sampled from `15-varied-drift.html`. This keeps the same black Culture-style starfield idea, but adds faint deep-space clouds, occasional meteors, and per-star randomized drift directions. Its Python renderer uses `uv` for the `numpy` dependency instead of requiring a system Python package. Generation defaults to 1.5x supersampling plus ffmpeg palette/dither optimization for better GIF fidelity, while runtime remains a single cached 30 FPS GIF.

```bash
omarchy-subtle-bg generate-varied-drift 30 12
omarchy-subtle-bg start-varied-drift 30 12
```

Quality can be increased at generation time without increasing runtime work:

```bash
# Faster generation, lower fidelity
OMARCHY_SUBTLE_BG_VARIED_RENDER_SCALE=1 omarchy-subtle-bg generate-varied-drift 30 12

# Sharper/smoother tiny stars, slower generation and larger cache file
OMARCHY_SUBTLE_BG_VARIED_RENDER_SCALE=2 omarchy-subtle-bg generate-varied-drift 30 12
```

To make it the startup background, change `hypr/autostart.lua` to:

```conf
o.launch_on_start("omarchy-subtle-bg start-varied-drift 30 12")
```

### Dense varied drift

Sampled from `16-varied-drift-dense.html`, which is the same visual with about 3× the star density and no visible overlay/text. Defaults to a longer 36 second loop before repeating:

```bash
OMARCHY_SUBTLE_BG_VARIED_RENDER_SCALE=2 omarchy-subtle-bg generate-varied-drift-dense 30 36
OMARCHY_SUBTLE_BG_VARIED_RENDER_SCALE=2 omarchy-subtle-bg start-varied-drift-dense 30 36
```

### Deep core drift

Sampled from `17-varied-drift-deep.html`, which builds on the varied drift visual with much more depth and a central pattern: a faint galactic-core glow with spiral arm dust, a thin elliptical orbital dust ring with drifting motes, a symmetric counter-rotating star constellation at the center (inner hexagon + outer 12-ring with interlocking squares, each ring rotating exactly one symmetry step per loop so the wrap stays seamless), four parallax star layers with depth-based color tinting, loose star clusters that drift as a group, and a few hero stars with soft cross glints. All extra structure is very low alpha so it stays wallpaper-subtle.

In the sampled renderer the static structure (core glow, spiral arms, nebulae, ring halo) is baked into a base image, while stars, clusters, ring motes, hero glints and meteors animate with loop-periodic math so the GIF wraps seamlessly. Defaults to a 36 second loop:

```bash
omarchy-subtle-bg generate-varied-drift-deep 30 36
omarchy-subtle-bg start-varied-drift-deep 30 36
```

The same `OMARCHY_SUBTLE_BG_VARIED_RENDER_SCALE` supersampling knob applies:

```bash
OMARCHY_SUBTLE_BG_VARIED_RENDER_SCALE=2 omarchy-subtle-bg generate-varied-drift-deep 30 36
```

To make it the startup background, change `hypr/autostart.lua` to:

```conf
o.launch_on_start("omarchy-subtle-bg start-varied-drift-deep 30 36")
```

### Arcane deep core drift

Sampled from `19-varied-drift-deep-arcane.html` (which builds on `18-varied-drift-deep-magnificent.html`). On top of the deep core visual it adds: a second counter-orbiting dust ring on an opposite tilt, a third outer constellation ring with clearly readable magic-circle line geometry, animated nebula complexes (drift/churn/breathe, rendered per-frame on a low-res additive layer), a slowly swaying ring of 24 procedural runes that each tumble subtly in 3D (yaw/pitch/roll + perspective), a full spellcast sequence once per loop (runes ignite one after another around the ring, hold fully lit, then release a thin bright shockwave ring — with a crisp rim, core flash and trailing echo — that calmly crosses the whole screen and exits past the viewport), occasional warp-star bursts (accelerating light-streaks flying outward from the core; tight cones, all-around scatters and lone strays), arcane stardust sparkles, two wandering planet-motes, and a deep indigo vignette baked into the base.

The whole scene is additionally refracted through an "extraplanar" water-caustic warp field (after lexrus' Ghostty `water_caustic.glsl` / zozuar's caustic noise): the field is computed per frame on a low-res grid and applied as a bilinear remap via OpenCV, plus a faint indigo caustic shimmer that rides on existing light. The magic circle (runes + constellation) is drawn after the warp so its symmetry is never distorted; the shockwave is drawn before it, so it bends with space.

Loop-periodicity notes: constellation rings rotate exact symmetry steps per loop; rune rotation is a sway and each glyph's 3D tumble uses integer cycles per loop; the cast sequence, shockwave, warp bursts and sparkle lives are scheduled to complete inside the loop window; the caustic warp field is made loop-periodic by crossfading it with a copy of itself one loop earlier.

Defaults are 50 fps (exact 2 cs GIF frame delay) and a 48 s loop for extra fidelity and enough time for the full cast sequence:

```bash
omarchy-subtle-bg generate-varied-drift-deep-arcane 50 48
omarchy-subtle-bg start-varied-drift-deep-arcane 50 48
```

Generation renders 2400 frames plus a per-frame warp remap, so expect it to take a while (tens of minutes at supersampled resolution); it needs `uv` (fetches `numpy` + `opencv-python-headless`). The same `OMARCHY_SUBTLE_BG_VARIED_RENDER_SCALE` supersampling knob applies:

```bash
OMARCHY_SUBTLE_BG_VARIED_RENDER_SCALE=2 omarchy-subtle-bg generate-varied-drift-deep-arcane 50 48
```

To make it the startup background, change `hypr/autostart.lua` to:

```conf
o.launch_on_start("omarchy-subtle-bg start-varied-drift-deep-arcane 50 48")
```

### Arcane fabric drift

Sampled from `21-varied-drift-deep-fabric.html` (builds on `20-varied-drift-deep-fabric.html` / the rendered arcane background above). It keeps the v19 extraplanar/arcane system and the v20 fabric composition: the innermost 6-star constellation keeps only its nodes (no connecting lines), the rune ritual fully vanishes before shockwave release and stays absent until the wave is done, then rebuilds the inactive rune ring sequentially, and the warped scene gets more subtle full-screen structure via faint cosmic-web filaments plus distant-galaxy smudges. v21 only retunes the spellcast shockwave — hairline rim, whisper soft-glow, tiny core flash — so the cast still reads without washing the screen. The magic circle remains unwarped; the shockwave and fabric layer are warped with the scene.

Defaults match the high-fidelity v19 render: 50 fps and a 48 s loop.

```bash
omarchy-subtle-bg generate-varied-drift-deep-fabric 50 48
omarchy-subtle-bg start-varied-drift-deep-fabric 50 48
```

The same supersampling knob applies:

```bash
OMARCHY_SUBTLE_BG_VARIED_RENDER_SCALE=2 omarchy-subtle-bg generate-varied-drift-deep-fabric 50 48
```

To make the unscrimmed fabric the startup background, change `hypr/autostart.lua` to:

```lua
o.launch_on_start("omarchy-subtle-bg start-varied-drift-deep-fabric 50 48")
```

Version-number aliases are also available for compatibility. Both `20` and `21`
aliases invoke the current v21 fabric renderer; they do not maintain separate renderers
or caches:

```bash
omarchy-subtle-bg generate-20-varied-drift-deep-fabric 50 48
omarchy-subtle-bg start-20-varied-drift-deep-fabric 50 48
omarchy-subtle-bg generate-21-varied-drift-deep-fabric 50 48
omarchy-subtle-bg start-21-varied-drift-deep-fabric 50 48
```

If an older louder-pulse fabric GIF is already cached, regenerate explicitly so the quiet v21 pulse is used:

```bash
omarchy-subtle-bg stop
rm -f ~/.cache/omarchy-subtle-bg/starfield/varied-drift-deep-fabric/*.gif
omarchy-subtle-bg generate-varied-drift-deep-fabric 50 48
omarchy-subtle-bg start-varied-drift-deep-fabric 50 48
```

### Menu-scrim fabric

Post-processes the existing fabric GIF with the same wash Super+Space uses
(`menu.scrim` / `#131419` at `0.5`). This writes a *new* cache file and leaves
the original fabric GIF untouched. It does not re-run the Python renderer.
This is the current startup wallpaper.

```bash
omarchy-subtle-bg generate-varied-drift-deep-fabric-scrim 50 48
omarchy-subtle-bg stop
omarchy-subtle-bg start-varied-drift-deep-fabric-scrim 50 48
```

Cached at:

```
~/.cache/omarchy-subtle-bg/starfield/varied-drift-deep-fabric-scrim/2880x1800-50fps-48s-r1p50-s131419-a50.gif
```

Override the wash if needed:

```bash
OMARCHY_SUBTLE_BG_SCRIM_COLOR=#131419 OMARCHY_SUBTLE_BG_SCRIM_ALPHA=0.5 \
  omarchy-subtle-bg generate-varied-drift-deep-fabric-scrim 50 48
```


Generation prints completed-frame progress and an ETA. The fabric renderer uses
streaming per-frame GIF palettes so ffmpeg does not retain the entire render in
memory. The previous full-video palette pipeline could leave the temporary GIF at
zero bytes for over an hour while buffering tens of gigabytes, eventually causing
heavy swapping or an out-of-memory failure.

For a faster first validation, render at native resolution and lower frame rate:

```bash
OMARCHY_SUBTLE_BG_VARIED_RENDER_SCALE=1 \
  omarchy-subtle-bg generate-21-varied-drift-deep-fabric 10 48
```

### Vast ocean drift

Sampled from `22-varied-drift-deep-ocean.html`. Builds on the fabric scene but
drops the magic circle / runes / shockwave. Adds a slow 3D fly-through (stars
approach from depth, grow, fade, recycle), denser side-biased starfield, and a
subtle Amarr-gold caustic sheen. Loop-periodic so the GIF wraps cleanly.

Defaults match the high-fidelity fabric render: 50 fps and a 48 s loop.

```bash
omarchy-subtle-bg generate-varied-drift-deep-ocean 50 48
omarchy-subtle-bg start-varied-drift-deep-ocean 50 48
```

The same supersampling knob applies:

```bash
OMARCHY_SUBTLE_BG_VARIED_RENDER_SCALE=2 omarchy-subtle-bg generate-varied-drift-deep-ocean 50 48
```

Startup currently uses the v23 gentle wallpaper instead of ocean.

Version-number alias:

```bash
omarchy-subtle-bg generate-22-varied-drift-deep-ocean 50 48
omarchy-subtle-bg start-22-varied-drift-deep-ocean 50 48
```

Cached at:

```
~/.cache/omarchy-subtle-bg/starfield/varied-drift-deep-ocean/
```

For a faster first validation, render at native resolution and lower frame rate:

```bash
OMARCHY_SUBTLE_BG_VARIED_RENDER_SCALE=1 \
  omarchy-subtle-bg generate-varied-drift-deep-ocean 10 48
```

### Gentle champagne drift

Sampled from `23-varied-drift-deep-gentle.html`. Same dense side-biased
starfield as v22, but no fly-through: stars, clusters and currents use
gentle loop-periodic 2D drift. Quiet champagne caustic. A few glyphs
tumble loosely through the field. No center constellation.

Defaults: 50 fps and a 48 s loop. This is the current startup wallpaper.

```bash
omarchy-subtle-bg generate-varied-drift-deep-gentle 50 48
omarchy-subtle-bg start-varied-drift-deep-gentle 50 48
```

```bash
OMARCHY_SUBTLE_BG_VARIED_RENDER_SCALE=2 omarchy-subtle-bg generate-varied-drift-deep-gentle 50 48
```

Menu-scrim variant (new GIF, original kept):

```bash
omarchy-subtle-bg generate-varied-drift-deep-gentle-scrim 50 48
omarchy-subtle-bg stop
omarchy-subtle-bg start-varied-drift-deep-gentle-scrim 50 48
```

Cached at:

```
~/.cache/omarchy-subtle-bg/starfield/varied-drift-deep-gentle/
```

### Subtle painterly gentle drift

Sampled from `25-varied-drift-deep-painterly-subtle.html`. It keeps v23's
loop-periodic stars, currents, glyphs and champagne caustic, then applies a
deterministic painterly pass: broad directional source daubs, multi-scale ragged
brush stamps, restrained value grouping, canvas tooth and quiet ochre/teal
pigment accents. The vivid `24-varied-drift-deep-painterly.html` remains an HTML
reference; v25 is the darker wallpaper-oriented variant.

Its generator reuses the existing cached
v23 gentle GIF and streams resampled frames through
`omarchy-subtle-bg-painterly.py`; it does **not** re-render the starfield when a
matching 48-second gentle source exists.

The runtime profile is intentionally 25 fps at the focused monitor's logical
size (1440x900 on the 2x laptop panel), while the source remains the full
2880x1800, 50 fps render. The ocean-slow movement stays smooth, but the runtime
GIF is 565 MB instead of the 3.1 GB physical-resolution master and loads into
`awww` reliably.

```bash
omarchy-subtle-bg generate-varied-drift-deep-painterly-subtle 25 48
omarchy-subtle-bg stop
omarchy-subtle-bg start-varied-drift-deep-painterly-subtle 25 48
```

Version-number aliases:

```bash
omarchy-subtle-bg generate-25-varied-drift-deep-painterly-subtle 25 48
omarchy-subtle-bg start-25-varied-drift-deep-painterly-subtle 25 48
```

Cached at:

```
~/.cache/omarchy-subtle-bg/starfield/varied-drift-deep-painterly-subtle/
```

If the focused monitor changes, `start-*` can reuse a completed v25 runtime
cache and lets `awww --resize crop` fit it. Running `generate-*` explicitly
creates the current monitor's logical-size cache. Override that size with
`OMARCHY_SUBTLE_BG_PAINTERLY_SIZE=WIDTHxHEIGHT` when needed.

### Menu-scrim ocean

Post-processes the existing ocean GIF with the same wash Super+Space uses
(`menu.scrim` / `#131419` at `0.5`). This writes a *new* cache file and leaves
the original ocean GIF untouched. It does not re-run the Python renderer.
```bash
omarchy-subtle-bg generate-varied-drift-deep-ocean-scrim 50 48
omarchy-subtle-bg stop
omarchy-subtle-bg start-varied-drift-deep-ocean-scrim 50 48
```

Cached at:

```
~/.cache/omarchy-subtle-bg/starfield/varied-drift-deep-ocean-scrim/
```

Override the wash if needed:

```bash
OMARCHY_SUBTLE_BG_SCRIM_COLOR=#131419 OMARCHY_SUBTLE_BG_SCRIM_ALPHA=0.5 \
  omarchy-subtle-bg generate-varied-drift-deep-ocean-scrim 50 48
```

## Changing to a new animated wallpaper

### 1. Create/tune the HTML reference

Make a standalone HTML/canvas file in this repo, e.g.:

```text
dotfiles/my-new-wallpaper.html
```

Keep it deterministic if possible:

- use a seeded RNG instead of raw `Math.random()`
- avoid browser-only state that is hard to reproduce
- keep the animation loop seamless or mathematically periodic
- prefer pure black/dark backgrounds if it should behave like a wallpaper

### 2. Add a renderer to `bin/omarchy-subtle-bg`

For best performance/reproducibility, port the visual logic into a generator function in:

```text
../bin/omarchy-subtle-bg
```

The current `generate_layered_drift` function is the template:

- detect monitor size via `hyprctl`
- generate raw RGB frames in Python
- pipe frames into `ffmpeg`
- output a looping GIF
- use periodic math so the final frame wraps smoothly to frame 0

For a new wallpaper, add matching commands, for example:

```bash
omarchy-subtle-bg generate-my-wallpaper 50 12
omarchy-subtle-bg start-my-wallpaper 50 12
```

### 3. Generate and preview

Example:

```bash
omarchy-subtle-bg generate-my-wallpaper 50 12
omarchy-subtle-bg start-my-wallpaper 50 12
omarchy-subtle-bg status
```

Check the generated file:

```bash
file ~/.cache/omarchy-subtle-bg/starfield/...gif
ls -lh ~/.cache/omarchy-subtle-bg/starfield/...gif
```

### 4. Test Omarchy fallback behavior

Before wiring it into startup, make sure normal wallpaper switching still works:

```bash
omarchy theme bg next
sleep 1
omarchy-subtle-bg status
pgrep -af 'omarchy-subtle-bg|awww|swaybg'
```

Expected:

- `omarchy-subtle-bg` stops
- `awww-daemon` exits
- `swaybg` owns the normal static wallpaper again

Then restart the animated wallpaper:

```bash
omarchy-subtle-bg start-my-wallpaper 50 12
```

### 5. Wire into Hyprland startup

Edit:

```text
hypr/autostart.lua
```

Replace the existing animated wallpaper command with the new one:

```conf
o.launch_on_start("omarchy-subtle-bg start-my-wallpaper 50 12")
```

Then validate:

```bash
hyprctl reload
hyprctl configerrors
```

### 6. Keep setup reproducible

`../setup` installs the user commands individually and links `hypr/autostart.lua`.
Add dependencies in `../install/packages.sh` and preview with `../setup --check`.

## Troubleshooting

### Animation running but desktop shows a static/black wallpaper

After Omarchy 4, check whether the shell background plugin is covering awww:

```bash
hyprctl layers | head -20
omarchy-subtle-bg status
jq '.disabledPlugins' ~/.config/omarchy/shell.json
```

You want only `awww-daemon` on the background layer, and `omarchy.background` disabled while the helper is running. Fix:

```bash
omarchy-subtle-bg stop
omarchy-subtle-bg start-varied-drift-deep-fabric 50 48
```

### Animated GIF stays black with only an external monitor active

On this machine, `awww` may own the HDMI background layer but remain black while
loading a large animated GIF when the internal laptop panel is disabled. This
also reproduces with the known-good v23 GIF, so it is not specific to the
painterly renderer. Restore the normal external-display wallpaper with:

```bash
omarchy-subtle-bg stop
```

When back on the laptop panel, start the configured v25 wallpaper normally:

```bash
omarchy-subtle-bg start-varied-drift-deep-painterly-subtle 25 48
```

### Regenerated GIF plays stale/frozen animation

awww caches processed animations in `~/.cache/awww/<version>/` keyed by file path. If a GIF is regenerated at the same path, the daemon may show the new first frame but replay the stale cached animation (or appear frozen). `omarchy-subtle-bg` now clears cache entries older than the GIF automatically on start; if it still looks wrong, clear manually:

```bash
omarchy-subtle-bg stop
rm -f ~/.cache/awww/*/_home_*omarchy-subtle-bg*
omarchy-subtle-bg start-varied-drift-deep 30 36
```

## Useful current commands

```bash
# Build the v28 cache, then play it (the first render can take a while).
omarchy-subtle-bg generate-rubin-ascension 25
omarchy-subtle-bg start-rubin-ascension 25

# Stop and restore the previous normal Omarchy wallpaper
omarchy-subtle-bg stop

# Status
omarchy-subtle-bg status

# Start the unpainted v23 source wallpaper
omarchy-subtle-bg start-varied-drift-deep-gentle 50 48
```
