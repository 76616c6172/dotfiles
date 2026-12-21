# hypr-icons-go

A self-contained, statically compiled Go rewrite of hypr-icons.py - a Hyprland workspace icon manager.

## Features

- Monitors Hyprland window events and updates workspace labels with application icons
- Zero runtime dependencies (single static binary)
- Supports custom icon configurations via JSON
- Compatible with all original Python script features and environment variables
- Fast and lightweight

## Building

### Static Binary (Recommended)

Build a fully static binary with zero dependencies:

```bash
cd hypr-icons-go
CGO_ENABLED=0 go build -ldflags="-s -w" -o hypr-icons
```

The resulting `hypr-icons` binary is completely self-contained and can be copied anywhere.

### Standard Build

```bash
cd hypr-icons-go
go build -o hypr-icons
```

## Installation

`./setup` builds the Go helper into `~/.local/share/dotvulpix/bin` and links
its wrapper into `~/.local/bin`. Omarchy starts it from `hypr/autostart.lua`.
Don't overwrite the wrapper when rebuilding manually.

## Configuration

### Environment Variables

All original Python script environment variables are supported:

- `HYPR_ICONS_CONFIG`: Path to custom icon JSON file (default: `~/.config/hypr/hypr-icons.json`)
- `HYPR_ICONS_DEDUP`: Deduplicate icons per workspace - `0`/`1` (default: `0`)
- `HYPR_ICONS_PANGO`: Enable Pango markup for icons - `0`/`1` (default: `1`)
- `HYPR_ICONS_SPAN`: Custom Pango span template (default: `<span size='medium' rise='+0'>%s</span>`)
- `HYPR_ICONS_RECONNECT_DELAY`: Seconds to wait before reconnecting (default: `1.0`)
- `HYPR_ICONS_DEBUG`: Enable debug logging - `0`/`1` (default: `0`)

### Custom Icons

Create `~/.config/hypr/hypr-icons.json` with custom icon mappings:

```json
{
  "firefox": "",
  "alacritty": "",
  "my-custom-app": ""
}
```

Application class names are case-insensitive. User config overrides built-in defaults.

## Built-in Icon Mappings

The binary includes comprehensive default icon mappings for:
- Terminals (Ghostty, Alacritty, Kitty, etc.)
- Browsers (Firefox, Chrome, Brave, etc.)
- Development tools (VS Code, Neovim, etc.)
- Chat/Social (Discord, Telegram, etc.)
- Media apps (Spotify, VLC, etc.)
- Productivity (Obsidian, LibreOffice, etc.)
- System tools (file managers, system monitors, etc.)

## Advantages over Python Version

- **No dependencies**: Single static binary, no Python runtime required
- **Faster startup**: Instant startup vs Python interpreter overhead
- **Lower memory**: More efficient memory usage
- **Easier deployment**: Just copy one file, no pip/package management

## Binary Size

The static binary is approximately 2-3 MB. This can be further reduced with:

```bash
# Build and compress
CGO_ENABLED=0 go build -ldflags="-s -w" -o hypr-icons
upx --best --lzma hypr-icons  # Optional: compress with UPX
```

## Compatibility

- Fully compatible with the original Python script
- Same configuration files and environment variables
- Same workspace renaming behavior
- Works with Hyprland's event socket protocol