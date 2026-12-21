# Omarchy shell customizations

`~/.config/omarchy/shell.json` is private desktop state, backed up by `vp`.
Setup links the plugins, waits for Omarchy to discover them and uses the native
plugin commands. Keep the existing layout, clock settings and unrelated widgets.
The default layout uses `nox.menu`, stock `omarchy.workspaces`, `nox.active-window`
and the `nox.battery` service. The unused `nox.workspaces` clone is archived.
If you manually selected it, run `omarchy plugin enable omarchy.workspaces`
before updating to switch back to the stock widget.

## Indicators: use the stock widget

Use `omarchy.indicators`, not the retired `nox.indicators` clone. Omarchy's
capability-scoped API does not expose the built-in notification, idle, and
night-light services to an ordinary third-party bar widget. The old clone's
service lookups returned null, leaving visible icons with no working toggles.

On a machine that still has the clone installed, switch before removing it:

```sh
omarchy plugin enable omarchy.indicators
```

Omarchy restores the source widget in the clone's existing bar position. For
an offline/private config restored after the clone has been removed, replace
`nox.indicators` with `omarchy.indicators` in `bar.layout` instead. The retired
clone must not remain selected. Setup does not install it or remove existing
unmanaged plugin directories.

The stock widget follows the existing theme, transparency, and hover layout.
The custom `dotvulpix-stay-awake-inhibit.service` still watches Omarchy's stock
`~/.local/state/omarchy/indicators/stay-awake` file, so sleep and lid-suspend
inhibition does not require a widget clone.
