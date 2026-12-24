# shellcheck shell=bash
configure_pi() {
  local agent=$HOME/.pi/agent defaults=$root/dotfiles/pi/settings.defaults.json
  local settings=$agent/settings.json
  # Older machines use a live ~/.pi symlink. Do not rewrite their settings.
  if [[ $agent -ef $root/dotfiles/pi/agent ]]; then return 0; fi
  if has_diff_review; then
    jq '.packages += ["./extensions/pi-diff-review"]' "$defaults" >"$work/pi-defaults"
    defaults=$work/pi-defaults
  fi
  if [[ ! -e $settings && ! -L $settings ]]; then
    install -Dm600 "$defaults" "$settings"
  elif [[ -f $settings && ! -L $settings ]]; then
    # Keep local model choices, device ID, credentials and other packages.
    jq -s '.[0] as $defaults | .[1] as $local | $defaults + $local |
      .packages = (reduce ($defaults.packages[]) as $p ($local.packages // [];
        if index($p) then . else . + [$p] end))' "$defaults" "$settings" >"$work/pi-settings"
    if ! jq -e -s '.[0] == .[1]' "$settings" "$work/pi-settings" >/dev/null; then
      backup "$settings"
      install -m600 "$work/pi-settings" "$settings"
    fi
  fi
  omarchy agent pi defaults
}

configure_plugins() {
  local plugins attempt id
  local -a wanted=(nox.menu nox.workspaces nox.active-window nox.battery nox.bar)
  omarchy-shell shell rescanPlugins >/dev/null
  # Discovery is asynchronous, just like in `omarchy plugin clone`.
  for ((attempt = 0; attempt < 40; attempt++)); do
    plugins=$(omarchy plugin list --json)
    if jq -e '($ARGS.positional - map(.id)) == []' --args "${wanted[@]}" <<<"$plugins" >/dev/null; then
      break
    fi
    sleep 0.05
  done
  ((attempt < 40)) || die 'Omarchy did not discover the custom plugins.'
  for id in "${wanted[@]}"; do
    if jq -e --arg id "$id" 'any(.[]; .id == $id and .enabled)' <<<"$plugins" >/dev/null; then continue; fi
    if [[ $id == nox.bar ]]; then
      # Leave independently installed replacement bars alone.
      if jq -e '(.bar.id // "omarchy.bar") == "omarchy.bar"' "$HOME/.config/omarchy/shell.json" >/dev/null; then
        omarchy bar use "$id"
      fi
    elif [[ $id == nox.active-window ]]; then
      omarchy plugin enable "$id" --after nox.workspaces
    else
      omarchy plugin enable "$id"
    fi
  done
}

center_bar_clock() {
  # Undo only our old grouped layout. Stock Omarchy already anchors the
  # clock alone, with hover controls extending to its right in centerEnd.
  if jq -e '[.bar.layout.centerEnd[]?.id] as $end |
      .bar.id == "nox.bar" and
      [.bar.layout.center[]?.id] == ["omarchy.clock", "omarchy.elsewhen", "omarchy.weather"] and
      ($end == [] or $end == ["omarchy.system-update"])' "$1" >/dev/null; then
    omarchy bar move omarchy.elsewhen --section centerEnd --index 0
    omarchy bar move omarchy.weather --after omarchy.elsewhen
  fi
}

configure_desktop() {
  local shell=$HOME/.config/omarchy/shell.json errors
  log 'Applying Omarchy defaults and user plugins'
  if [[ $(omarchy default terminal) != ghostty ]]; then omarchy default terminal ghostty; fi
  if [[ $(omarchy default editor) != nvim ]]; then omarchy default editor nvim; fi
  if [[ $(omarchy theme current) != 'Nox Oscura' ]]; then omarchy theme set nox-oscura; fi
  gsettings set org.gnome.desktop.interface cursor-theme nier-cursors-bin
  gsettings set org.gnome.desktop.interface cursor-size 24

  # Let Omarchy handle clone/source replacement, keeping private widget settings.
  configure_plugins
  center_bar_clock "$shell"
  if [[ $(jq -r '.dock.visibility' "$shell") != hidden ]]; then omarchy dock visibility hidden; fi

  hyprctl reload
  errors=$(hyprctl configerrors)
  [[ -z $errors ]] || die "Hyprland reported configuration errors: $errors"
  omarchy restart terminal
  mkdir -p -- "$HOME/.obsidian"
  if jq -e '(.disabledPlugins // []) | index("omarchy.background") != null' "$shell" >/dev/null && ! pgrep -x awww-daemon >/dev/null; then
    # A private snapshot taken during playback can have the stock layer disabled.
    omarchy plugin enable omarchy.background
  fi
  if $wallpaper && ! "$root/install/wallpaper.sh"; then
    log 'Could not select Rubin Ascension. Keeping the current Omarchy background.' >&2
  fi
}
