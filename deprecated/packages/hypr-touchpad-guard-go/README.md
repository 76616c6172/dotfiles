# hypr-touchpad-guard-go (retired)

Do not reinstall this service. See [removing an existing installation](../../README.md#touchpad-guard).

Tiny Hyprland helper that temporarily suppresses the touchpad after keyboard input (Ghostty by default).

## Safety choices

- Suppresses via exclusive `EVIOCGRAB` on the touchpad evdev node. Hyprland `device[...]:enabled` is left enabled so libinput is never hard-cut mid-stream.
- Refuses to run until the configured touchpad exists in `hyprctl devices -j`.
- `TOUCHPAD_DEVICE=auto` is supported, but only resolves when exactly one Hyprland mouse device name contains `touchpad`; multiple matches are treated as unsafe.
- `KEYBOARD_DEVICE=auto` prefers `keyd virtual keyboard` when keyd is running, otherwise falls back to `INTERNAL_KEYBOARD_DEVICE`.
- If `IGNORE_WHEN_EXTERNAL_KEYBOARD_PRESENT=true`, physical USB/Bluetooth keyboards prevent suppression from triggering.
- If `ONLY_WHEN_ACTIVE_CLASSES` is non-empty, suppression only triggers when the focused Hyprland window `class`/`initialClass` matches one of the comma-separated values (default: Ghostty). Focus leaving those classes releases the grab immediately via the Hyprland event socket.
- Pressing left/right Super, or another key while Super is held, does not trigger suppression.
- Grab/ungrab only after a short zero-contact settle window. Cutting or restoring while a finger is down is what creates the classic +1 phantom finger (1-finger won't move cursor, 2-finger moves, 3-finger clicks).
- Failed grab/ungrab attempts are retried; focus-leave / shutdown paths always try to release the grab.
- On startup/shutdown, the Hyprland touchpad device is explicitly re-enabled (cleanup for older builds that toggled `device:enabled`).

## Runtime config

The service reads optional machine-specific overrides from:

```sh
~/.config/hypr-touchpad-guard/config.env
```

Defaults live in `main.go`. These notes describe the retired service, not the current setup.

Important values:

```sh
DISABLE_MS=500
KEYBOARD_DEVICE=auto
INTERNAL_KEYBOARD_DEVICE=/dev/input/by-path/platform-i8042-serio-0-event-kbd
TOUCHPAD_DEVICE=auto
IGNORE_WHEN_EXTERNAL_KEYBOARD_PRESENT=true
ONLY_WHEN_ACTIVE_CLASSES=com.mitchellh.ghostty

# Optional. Per-toggle enable/disable traces stay off unless set.
# DEBUG=1
```

By default the service only logs startup, waits/reconnects, and failures.
Set `DEBUG=1` in `config.env` (or the process environment) to log every grab/ungrab transition.

## Build

```sh
CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o hypr-touchpad-guard .
```

The former installer wrote the binary to:

```sh
~/.local/share/dotvulpix/bin/hypr-touchpad-guard
```

The tracked `bin/hypr-touchpad-guard` wrapper executes that compiled binary.
