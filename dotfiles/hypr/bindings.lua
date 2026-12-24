-- Keep only your personal keybinding overrides here. Add new bindings or
-- unbind defaults before replacing them.

-- See current bindings and descriptions:
--   omarchy menu keybindings --print

-- To disable every Omarchy default binding, set this in
-- ~/.config/hypr/hyprland.lua before require("default.hypr.omarchy"), then add
-- only the bindings you want below:
--   omarchy_default_bindings = false

-- To disable all preinstalled app/webapp bindings, set:
--   omarchy_preinstalled_bindings = false

-- Add a new binding.
-- o.bind("SUPER + SHIFT + R", "SSH", "alacritty -e ssh your-server")

-- Change an existing binding by unbinding it first, then binding the key again.
-- This example changes SUPER+SPACE from the launcher to the Omarchy root menu.
-- hl.unbind("SUPER + SPACE")
-- o.bind("SUPER + SPACE", "Omarchy menu", "omarchy-menu toggle root")

-- Disable a default binding without replacing it.
-- hl.unbind("SUPER + SHIFT + B")

-- Logitech MX Keys examples:
-- o.bind("SUPER + SHIFT + S", nil, "omarchy-capture-screenshot")
-- o.bind("SUPER + H", nil, "voxtype record toggle")
-- o.bind("SUPER + PERIOD", nil, "omarchy-shell shell toggle omarchy.emojis")

-- Standard XKB codes for left/right Super after keyd. Hyprland treats the
-- names as mutually exclusive modifiers; the codes get independent releases
-- even if both are down. Pass through Super+Shift+Space and other chords.
for side, key in pairs({ left = "code:133", right = "code:134" }) do
  o.bind(key, nil, hl.dsp.global("nox:bar-" .. side), {
    non_consuming = true, ignore_mods = true, transparent = true, submap_universal = true,
  })
end

-- Notes on Omarchy's scratchpad; retain SUPER+S as an alias.
-- SUPER+S was the stock scratchpad toggle; grave was unbound.
hl.unbind("SUPER + S")
o.bind("SUPER + S", "Toggle notes scratchpad", "dotvulpix-scratchpad")
o.bind("SUPER + grave", "Toggle notes scratchpad", "dotvulpix-scratchpad")

-- Restore the pre-Omarchy 4 close-window shortcut.
hl.unbind("SUPER + W")
o.bind("SUPER + Q", "Close window", hl.dsp.window.close())

-- Move displaced Omarchy actions off the Vim focus keys.
o.bind("SUPER + W", "Toggle window split", hl.dsp.layout("togglesplit"))
o.bind("SUPER + SHIFT + K", "Keybindings", "omarchy-menu-keybindings")
o.bind("SUPER + SHIFT + L", "Toggle workspace layout", "omarchy-hyprland-workspace-layout-toggle")

-- Add Vim-style directional focus while retaining the arrow-key bindings.
hl.unbind("SUPER + J")
hl.unbind("SUPER + K")
hl.unbind("SUPER + L")
o.bind("SUPER + H", "Focus on left window", hl.dsp.focus({ direction = "l" }))
o.bind("SUPER + J", "Focus on below window", hl.dsp.focus({ direction = "d" }))
o.bind("SUPER + K", "Focus on above window", hl.dsp.focus({ direction = "u" }))
o.bind("SUPER + L", "Focus on right window", hl.dsp.focus({ direction = "r" }))

-- Open pi in a new Ghostty tab; leave CTRL+N alone in other apps.
-- Synthetic key up is separate because send_key_state can otherwise leave CTRL held.
local function send_ctrl_key(key, after_release)
  hl.dispatch(hl.dsp.send_key_state({ mods = "CTRL", key = key, state = "down" }))
  hl.timer(function()
    hl.dispatch(hl.dsp.send_key_state({ mods = "CTRL", key = key, state = "up" }))
    if after_release then after_release() end
  end, { timeout = 50, type = "oneshot" })
end

o.bind("CTRL + N", "Pi in new Ghostty tab", function()
  local window = hl.get_active_window()
  if not window or window.class ~= "com.mitchellh.ghostty" then
    send_ctrl_key("N")
    return
  end

  send_ctrl_key("T", function()
    hl.timer(function()
      local active = hl.get_active_window()
      if active and active.address == window.address then
        hl.exec_cmd("wtype pi -k Return")
      end
    end, { timeout = 250, type = "oneshot" })
  end)
end)

-- Move the active window to workspaces 1-10 with SUPER+CTRL+1-0.
-- This replaces Omarchy's default Bar panel 1-9 bindings.
for workspace = 1, 10 do
  local key = "code:" .. tostring(workspace + 9)
  hl.unbind("SUPER + CTRL + " .. key)
  o.bind(
    "SUPER + CTRL + " .. key,
    "Move window to workspace " .. workspace,
    hl.dsp.window.move({ workspace = tostring(workspace) })
  )
end

-- Keep Bar panels 2-9 available on SUPER+SHIFT+2-9 instead.
for panel = 2, 9 do
  local key = "code:" .. tostring(panel + 9)
  hl.unbind("SUPER + SHIFT + " .. key)
  o.bind(
    "SUPER + SHIFT + " .. key,
    "Bar panel " .. panel,
    "omarchy-shell -q shell togglePanelAt right " .. panel
  )
end

-- Dictation keys from before Alt + Space and Right Alt became the defaults.
-- Remove these lines to give the keys back to applications.
if o.dictation_installed and o.dictation_installed() then
  o.rebind("SUPER + CTRL + X", "Toggle dictation", "omarchy-dictation toggle")
  o.bind_hold("F9", "Start dictation (push-to-talk)", "omarchy-dictation start", "Stop dictation (push-to-talk)", "omarchy-dictation stop")
end
