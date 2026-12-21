# shellcheck shell=bash
install_packages() {
  local pkg
  local -a packages=(go foot ffmpeg imagemagick inter-font keychain restic keyd uv zsh
    tmux wtype fzf fd zoxide jq eza bat inotify-tools neovim nodejs npm tobi-try)
  local -a aur=(maplemono-nf-unhinted nier-cursors-bin)
  command -v awww >/dev/null || packages+=(awww)
  if $wallpaper && ! command -v chromium >/dev/null; then packages+=(chromium); fi
  if $check; then
    log "Arch/Omarchy: ${packages[*]}"
    log 'Curated: pi-coding-agent github-cli; terminal: ghostty'
    log "AUR: ${aur[*]}"
    return
  fi

  log 'Installing missing packages through Omarchy'
  omarchy pkg add "${packages[@]}"
  omarchy-pkg-add-curated pi-coding-agent github-cli
  if ! command -v ghostty >/dev/null; then
    omarchy install terminal ghostty
    command -v ghostty >/dev/null || die 'Ghostty installation failed.'
  fi
  for pkg in "${aur[@]}"; do
    if ! pacman -Q "$pkg" &>/dev/null; then omarchy pkg aur add "$pkg"; fi
  done
}

build_helpers() {
  local name target
  local -a names=(hypr-icons)
  if [[ $touchpad == on ]]; then names+=(hypr-touchpad-guard); fi
  for name in "${names[@]}"; do
    log "Building $name"
    target=$HOME/.local/share/dotvulpix/bin/$name
    CGO_ENABLED=0 go build -C "$root/packages/$name-go" -buildvcs=false -trimpath -ldflags='-s -w' -o "$work/$name" .
    if [[ ! -x $target ]] || ! cmp -s "$work/$name" "$target"; then
      install -Dm755 "$work/$name" "$target"
      if [[ $name == hypr-touchpad-guard ]]; then guard_changed=true; fi
    fi
  done
}

install_pi_dependencies() {
  local path dir stamp version
  for path in pi-changes pi-diff-review; do
    dir=$root/dotfiles/pi/agent/extensions/$path
    if [[ $path == pi-diff-review ]] && ! has_diff_review; then continue; fi
    stamp=$dir/node_modules/.dotvulpix-lock
    version=$(cd "$dir" && sha256sum package.json package-lock.json)
    if [[ -f $stamp && $(<"$stamp") == "$version" ]]; then continue; fi
    log "Installing locked Pi dependencies: extensions/$path"
    (cd "$dir" && npm ci --ignore-scripts --omit=dev --legacy-peer-deps --no-audit --no-fund)
    if [[ $path == pi-diff-review ]]; then node "$dir/scripts/sync-monaco.mjs"; fi
    printf '%s\n' "$version" >"$stamp"
  done
}
