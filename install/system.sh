# shellcheck shell=bash

install_system_file() {
  local src=$root/system/$1 dest=$2
  if [[ ! -L $dest ]] && cmp -s "$src" "$dest"; then return 0; fi
  log "Install $dest (numbered backup if replacing)"
  sudo install -DT --backup=numbered -m644 -o root -g root -- "$src" "$dest"
  keyd_changed=true
}

# libinput reads one shared local file. Keep machine-specific rules and never
# override an existing keyd policy, even if it uses a different section name.
install_keyd_quirk() {
  local dest=$1 rule=$root/system/etc-libinput/local-overrides.quirks
  local staged=$work/libinput/local-overrides.quirks
  if [[ -L ${dest%/*} || -L $dest || ( -e $dest && ( ! -f $dest || ! -r $dest ) ) ]]; then
    log "Skipping linked or inaccessible $dest; merge $rule manually." >&2
    return 0
  fi
  if [[ -f $dest ]] && grep -Eiq '^[[:space:]]*(\[keyd virtual keyboard\]|MatchName[[:space:]]*=[[:space:]]*keyd.*keyboard)' "$dest"; then
    log "Keeping existing keyd rule in $dest"
    return 0
  fi

  mkdir -p -- "${staged%/*}"
  {
    if [[ -s $dest ]]; then
      cat -- "$dest"
      printf '\n\n'
    fi
    cat -- "$rule"
  } >"$staged"
  libinput quirks validate --data-dir "${staged%/*}" || die "Invalid libinput rules; not changing $dest"
  sudo install -DT --backup=numbered -m644 -o root -g root -- "$staged" "$dest"
  log 'Installed the keyd libinput rule. Log out and back in or reboot to activate native typing protection.'
}

install_user_unit() {
  local src=$root/systemd/user/$1 dest=$HOME/.config/systemd/user/$1
  unit_changed=false
  if [[ ! -L $dest ]] && cmp -s "$src" "$dest"; then return 0; fi
  if [[ -e $dest || -L $dest ]]; then backup "$dest"; fi
  install -Dm644 -- "$src" "$dest"
  systemctl --user daemon-reload
  unit_changed=true
}

configure_system() {
  local user keyd_changed=false unit_changed=false
  local stay_awake=dotvulpix-stay-awake-inhibit.service
  user=$(id -un)
  if [[ $(getent passwd "$user" | cut -d: -f7) != /usr/bin/zsh ]]; then
    sudo usermod -s /usr/bin/zsh "$user"
  fi

  install_keyd_quirk /etc/libinput/local-overrides.quirks
  install_system_file etc-keyd/default.conf /etc/keyd/default.conf
  install_system_file etc-keyd/magic-keyboard.conf /etc/keyd/magic-keyboard.conf
  install_system_file etc-systemd/system/dotvulpix-keyd-reload.service /etc/systemd/system/dotvulpix-keyd-reload.service
  install_system_file etc-udev/rules.d/99-dotvulpix-keyd-reload.rules /etc/udev/rules.d/99-dotvulpix-keyd-reload.rules
  if $keyd_changed; then
    sudo systemctl daemon-reload
    sudo udevadm control --reload-rules
    sudo systemctl restart keyd.service
  fi
  sudo systemctl enable --now keyd.service

  # Omarchy now changes profiles itself on AC/battery events.
  if [[ -f $HOME/.config/systemd/user/dotvulpix-power-profile-auto.service ]]; then
    systemctl --user disable --now dotvulpix-power-profile-auto.service
  fi
  install_user_unit omarchy-crash-watch.service.d/urgency.conf
  if $unit_changed; then systemctl --user try-restart omarchy-crash-watch.service; fi
  install_user_unit "$stay_awake"
  systemctl --user enable "$stay_awake"
  if $unit_changed; then
    systemctl --user restart "$stay_awake"
  else
    systemctl --user start "$stay_awake"
  fi
}
