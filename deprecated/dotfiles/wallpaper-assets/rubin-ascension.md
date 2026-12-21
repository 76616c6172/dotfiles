# Rubin Ascension · v28

Open [`../28-varied-drift-rubin-ascension.html`](../28-varied-drift-rubin-ascension.html)
directly in a browser with the local texture, or use the [archived Wallpaper Atlas](../../index.html).
The [desktop wallpaper](../../../dotfiles/ANIMATED_BACKGROUNDS.md) uses the finished MP4, not this renderer.

## Choreography

- **4–17 seconds:** an omen before a face. Small groups of stars awaken;
  drifting silken light catches sparse, cool glyphs inside a barely visible veil.
- **12–36 seconds:** warped clouds of light resolve the face before the shoulders.
  He makes one deliberate turn inward (10–32s), rather than oscillating.
- **32–52 seconds:** a contemplative tilt settles into one slow approving nod
  (40–45s downward, 45–52s recovery). The light warms almost imperceptibly.
- **56–85 seconds:** he turns back toward the darkness (56–78s) as the glyphs
  dissolve and motes peel away upward (58–85s). The pose resets only while absent.
- **85–112 seconds:** only the original Gentle Drift field remains.

The turn is an intentionally shallow **2.5D illusion from one still image**,
not a reconstructed/rigged face or generated views of unseen features. A
hand-shaped relief surface separates the nose, cheeks/hair and shoulders;
small yaw, pitch, roll and parallax give it life without a large rubbery warp.

## Controls

- **R / Replay entrance:** restart at 4 seconds (does not override reduced motion).
- **P / Hold presence:** keep the figure visible throughout the gesture cycle.
- **Sway / turn:** initially **50%**, range 0–160%; zero removes pose movement,
  not the reveal/dust cycle.
- **Presence:** initially **42%**, range 0–65%; zero disables the entire added pass.
  Both initial values are owned by `DEFAULTS` in the renderer and synced to the UI.
- **Explore cycle:** scrub to any moment; this pauses and exits Hold mode.
- **Space:** pause/resume. **H:** hide/show controls. **?:** show controls.
- Reduced-motion preferences and `?still=1` start paused with the portrait visible.

## Implementation

[`rubin-ascension.js`](rubin-ascension.js) contains the portrait animation.
The original four texture layers are combined once after decoding.
[`rubin-eye-detail.js`](rubin-eye-detail.js) then applies a small, one-time alpha
contrast correction around the source's two closed lash lines. It reinforces
existing glyph strokes and quiets adjacent eye texture without filling glyph
gaps or drawing new eyes. Eye-area portrait star glints are attenuated so they
do not suggest pupils. The corrected texture shares the same relief, reveal,
and nod in WebGL and the 2D fallback; the shared v26 atlas stays unchanged. A static
40×40 relief mesh is rendered with one WebGL draw, using a domain-warped veil reveal
and an offscreen target capped at 1600×1100. A bounded set of 720 deterministic
motes follows the same projected surface. Everything sits behind the foreground
stars and passes through Gentle Drift's existing quiet refraction.

The browser preview requires no dependencies, per-frame pixel readback, or
atlas rebuild. If the extra WebGL pass cannot initialize or loses context, it
falls back to a flat affine sway/fade with the same dust and aura.

## Optional GIF export

For desktop installation, [use the bundled loop](../../../dotfiles/ANIMATED_BACKGROUNDS.md).
Run these historical examples from `deprecated/`, not the repository root. This is not part of setup or login.

`bin/omarchy-subtle-bg-rubin.py` renders the actual approved HTML/JS in headless
Chromium with seeded randomness and an explicitly stepped clock. It preserves
the **42% presence / 50% motion** defaults and the eye-detail correction, rather
than approximating them in a separate Python implementation. Both WebGL passes
must initialize successfully for export.

The default cache is **25 fps, 112 seconds, at the display's logical resolution**
(1440×900 on the 2880×1800 / scale-2 laptop). The final 12 seconds, after Rick is
gone, gently crossfade the nonperiodic starfield to its first frame. A lossless
temporary video is converted using one global GIF palette and stable ordered
dithering. Frame count, duration, dimensions, full decoding and the raw loop seam
are checked before the GIF is published atomically. A failed encode keeps its
lossless `.render.mkv` for recovery; a successful encode removes it.

```bash
# Slow, explicit generation; never performed implicitly at login.
./bin/omarchy-subtle-bg generate-rubin-ascension 25
# Print the content-versioned cache path.
./bin/omarchy-subtle-bg path-rubin-ascension 25
# Preview this specific render natively, even if a packaged MP4 is installed.
omarchy theme bg set "$(./bin/omarchy-subtle-bg path-rubin-ascension 25)"
```

Generation needs `uv`, Chromium, ffmpeg and ffprobe; `uv` resolves Playwright and
Pillow through inline script dependencies. `OMARCHY_SUBTLE_BG_RUBIN_SIZE=WIDTHxHEIGHT`
overrides the logical render size. Source changes produce a new cache name.
OWE transcodes GIFs on first use. Use the bundled MP4 for the original 25 fps
without a local conversion.

For long renders, use a detached user service so a terminal/tool timeout cannot
kill the job:

```bash
systemd-run --user --unit=dotvulpix-render-rubin \
  --property=Type=exec --property=Nice=10 --property=CPUWeight=20 \
  --property=RuntimeMaxSec=infinity --property=TimeoutStartSec=infinity \
  "$PWD/bin/omarchy-subtle-bg" generate-rubin-ascension 25
journalctl --user -fu dotvulpix-render-rubin
```

The cache contains a `.json` validation report, `.peak.png`, `.preview.jpg` and palette
beside the completed GIF. Large generated files remain outside the repository.
The initial full render/encode/validation took about 21 minutes.

Choreography and eye-detail regression tests (Node.js, no extra dependencies):

```bash
node --test dotfiles/wallpaper-assets/rubin-*.test.cjs
```

Image provenance and atlas rebuild instructions remain in [README.md](README.md).
