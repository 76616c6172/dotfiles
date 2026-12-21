-- Keep borders monochrome across theme changes.
local active_border_color = "rgb(686868)"
local inactive_border_color = "rgb(353535)"

-- Restore the rounded corners used before Omarchy 4.
hl.config({
  general = {
    border_size = 1,
    col = {
      active_border = active_border_color,
      inactive_border = inactive_border_color,
    },
  },
  group = {
    col = {
      border_active = active_border_color,
      border_inactive = inactive_border_color,
    },
  },
  decoration = {
    rounding = 14,
  },
  cursor = {
    warp_on_change_workspace = 0,
    hide_on_key_press = false,
  },
})

-- Show/hide special workspaces instantly; keep normal workspace/window effects.
hl.animation({ leaf = "specialWorkspace", enabled = false })
o.window({ workspace = "special:scratchpad" }, { no_anim = true })

-- Ghostty normally renders at 80% background opacity. Ignore its own alpha
-- here and apply 95% opacity (5% transparency) only on the scratchpad.
o.window({ class = "com\\.mitchellh\\.ghostty(\\.obsidian)?", workspace = "special:scratchpad" }, {
  force_rgbx = true,
  opacity = "0.95 override 0.95 override 0.95 override",
})

-- New notes terminals land hidden on the native scratchpad, even at login.
o.window("com\\.mitchellh\\.ghostty\\.obsidian", {
  workspace = "special:scratchpad silent",
  no_anim = true,
})

-- Keep NieR cursors across theme switches. Omarchy 4 only sets cursor size
-- in default/hypr/envs.lua; the old hypr/envs.conf is no longer loaded.
hl.env("XCURSOR_THEME", "nier-cursors-bin")
hl.env("XCURSOR_SIZE", "24")
hl.env("HYPRCURSOR_SIZE", "24")

-- Opt another application in to Omarchy's standard transparency.
-- Find its class with: hyprctl clients
-- o.transparent_window("my-app")
-- o.transparent_window("my-app", "0.9 0.85") -- Custom active/inactive opacity.
