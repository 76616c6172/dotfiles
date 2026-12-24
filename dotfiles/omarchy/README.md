# Omarchy shell customizations

`~/.config/omarchy/shell.json` is private desktop state, backed up by `vp`.
Setup links the plugins, waits for Omarchy to discover them and uses the native
plugin commands. Keep the existing layout, clock settings and unrelated widgets.
The default layout uses `nox.menu`, `nox.workspaces`, `nox.active-window`
and the `nox.battery` service.

## Hover controls and temporary bar

[`nox.bar`](plugins/nox.bar/) extends Omarchy's installed bar. Hover anywhere
on a monitor's bar to show the Omarchy logo, world clock and weather controls.
The menu keeps its space so workspaces stay put. The date and time stay
centered in `center`. The world clock and weather appear to their right in
`centerEnd` without shifting the clock. Setup migrates the previous grouped
layout and leaves custom arrangements, clock format and cities alone.

**Super+Shift+Space** still toggles the bar normally. With the bar hidden,
hold either **Super** for 160 ms to show it over windows, including fullscreen
ones. Release to hide it. This uses Hyprland global shortcuts and the same
bar surface, without changing the saved toggle or reserving window space.

Use `omarchy bar use omarchy.bar` to revert or `omarchy bar use nox.bar` to
switch back. Setup selects `nox.bar` only from the stock bar.

## Workspace apps

[`nox.workspaces`](plugins/nox.workspaces/) replaces the stock widget in place.
It reads each workspace's live Quickshell window list, without polling, renaming
workspaces or starting `hypr-icons`. On older installations the previous helper
exits at logout; the updated autostart no longer launches it.

The bar shows occupied workspaces and the current workspace, even if empty.
Each app gets one monochrome mark. Hover anywhere on the bar to reveal the
active app's name; hover a workspace for its apps and duplicate window counts.
The active badge shows the layout: square for tiling, circle for scrolling,
triangle for floating. Click to switch, click the active workspace to change
layout, or scroll through the visible workspaces. Monitor-local numbering,
visiting workspaces and the special-workspace exclusion follow Omarchy.

- `omarchy plugin enable omarchy.workspaces` restores the stock widget.
- `omarchy plugin enable nox.workspaces` switches back, as does running setup.
- Edit [Apps.js](plugins/nox.workspaces/Apps.js) to add mappings. Unknown apps get
  a boxed initial. The widget never uses window titles for labels.

The base is Omarchy 4.6.3's `Workspaces.qml` ([MIT](plugins/nox.workspaces/OMARCHY-LICENSE)).
Brave, Cursor and Ghostty SVGs are from [Simple Icons](https://github.com/simple-icons/simple-icons)
(CC0); the Rex mark is a custom silhouette. Other glyphs use Maple Mono NF.
After changes, run `node --test tests/workspaces.test.cjs` and
`omarchy agent look plugin dotfiles/omarchy/plugins/nox.workspaces` from the repository root.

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
