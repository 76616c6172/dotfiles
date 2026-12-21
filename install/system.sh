# shellcheck shell=bash
guard_changed=false

install_system_file() {
  local src=$root/system/$1 dest=$2
  if [[ ! -L $dest ]] && cmp -s "$src" "$dest"; then return 0; fi
  log "Install $dest (numbered backup if replacing)"
  sudo install -DT --backup=numbered -m644 -o root -g root -- "$src" "$dest"
  keyd_changed=true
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

enable_user_service() {
  local unit=$1 changed=${2:-false}
  install_user_unit "$unit"
  systemctl --user enable "$unit"
  if $unit_changed || $changed; then
    systemctl --user restart "$unit"
  else
    systemctl --user start "$unit"
  fi
}

configure_system() {
  local user keyd_changed=false
  user=$(id -un)
  if [[ $(getent passwd "$user" | cut -d: -f7) != /usr/bin/zsh ]]; then
    sudo usermod -s /usr/bin/zsh "$user"
  fi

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
  enable_user_service dotvulpix-stay-awake-inhibit.service

  if [[ $touchpad == on ]]; then
    if [[ " $(id -nG "$user") " != *' input '* ]]; then
      log 'Granting input device access for the touchpad guard; log out and back in.'
      sudo usermod -aG input "$user"
    fi
    enable_user_service hypr-touchpad-guard.service "$guard_changed"
  elif [[ -f $HOME/.config/systemd/user/hypr-touchpad-guard.service ]]; then
    systemctl --user disable --now hypr-touchpad-guard.service
  fi
}
