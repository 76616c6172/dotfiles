# Animated Backgrounds

Omarchy's wallpaper engine (OWE) plays the [bundled Rubin Ascension v28 video](wallpaper-assets/rubin-ascension.mp4) directly. The silent H.264 MP4 is a 60.5 MiB CRF 16 encode of the complete original GIF: **1440×900, 25 fps, 2,800 frames, 112 seconds**. No WebP, portrait texture, Chromium, login command or `awww` overlay is needed.

## Installation

A normal clone includes the video. Both `./setup --public` and `./setup` select it unless you pass `--skip-wallpaper`. To apply just the wallpaper from an updated checkout:

```bash
./install/wallpaper.sh
```

The [installer](../install/wallpaper.sh) verifies the [SHA-256](wallpaper-assets/rubin-ascension.sha256) before copying the video to `~/.config/omarchy/backgrounds/nox-oscura/`. Rerun it to upgrade the previous 40.3 MiB MP4 in place. It refreshes OWE if the video is playing, reuses the high-quality copy on subsequent runs and never replaces custom files or symlinks. A verified older MP4 or GIF still works if the bundle is missing.

To verify the bundled file independently (the other hashes identify the previous MP4 and original GIF):

```bash
(cd dotfiles/wallpaper-assets && sha256sum --check --ignore-missing rubin-ascension.sha256)
```

## Playback

Omarchy remembers the selection at login. Normal background switching, hardware decoding and pause policy are handled by Omarchy and its stock `owed.service`.

```bash
omarchy theme bg set ~/.config/omarchy/backgrounds/nox-oscura/rubin-ascension.mp4
owe status          # selected source and pause reason
owe render-status   # decoder, time position and frames presented
omarchy theme bg next
```

For a different file, use `omarchy theme bg set /path/to/video.mp4` directly. The [prototype gallery](../deprecated/index.html) and [offline renderer](../deprecated/dotfiles/wallpaper-assets/rubin-ascension.md#optional-gif-export) are archived; setup neither installs nor runs them.
