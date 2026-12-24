# shellcheck shell=bash
# Only these public sources are installed. Never glob bin/ or link all of ~/.pi.
link_sources=()
link_targets=()
link() {
  link_sources+=("$root/$1")
  link_targets+=("$HOME/$2")
}

has_diff_review() {
  [[ -f $root/dotfiles/pi/agent/extensions/pi-diff-review/package-lock.json ]]
}
collect_links() {
  local name
  for name in dotvulpix-{crash-watch,scratchpad,stay-awake-inhibit} \
    omarchy-launch-{floating-terminal-with-presentation,or-focus-tui,tui} \
    pi-cloud vulpix-private; do
    link "bin/$name" ".local/bin/$name"
  done

  link dotfiles/zsh/.zshrc .zshrc
  link dotfiles/zsh/powerlevel10k/p10k.zsh .p10k.zsh
  link dotfiles/zsh/fzf-tab .config/fzf-tab
  link dotfiles/zsh/fzf-zoxide/.zoxide_fzf_dir .zoxide_fzf_dir
  link dotfiles/tmux/.tmux.conf .tmux.conf
  link dotfiles/git/config .config/git/dotvulpix.conf
  link dotfiles/git/.git-commit-template .git-commit-template
  link dotfiles/icons/default/index.theme .icons/default/index.theme
  link dotfiles/gtkrc-2.0 .gtkrc-2.0
  link dotfiles/nox-oscura .config/omarchy/themes/nox-oscura
  for name in alacritty/alacritty.toml fontconfig/fonts.conf foot/foot.ini ghostty/{config,small-tabs.css} \
    gtk-{3,4}.0/settings.ini nvim superfile zed/{settings.json,keymap.json,themes} \
    hypr/{autostart,bindings,input,looknfeel}.lua \
    omarchy/plugins/nox.{active-window,bar,battery,menu,workspaces}; do
    link "dotfiles/$name" ".config/$name"
  done

  # Leave auth, settings, sessions, skills and Omarchy's managed extensions local.
  for name in AGENTS.md keybindings.json resources/visual-explainer \
    themes/{modern-dark,nightowl,nox-oscura,soft-noxcura}.json \
    extensions/{exhash-tools,pi-changes,pi-grok,pi-tool-display} \
    extensions/{follow-on-type,notify,window-title-status}.ts; do
    link "dotfiles/pi/agent/$name" ".pi/agent/$name"
  done
  if has_diff_review; then
    link dotfiles/pi/agent/extensions/pi-diff-review .pi/agent/extensions/pi-diff-review
  fi
}

validate_sources() {
  local src
  if $wallpaper; then
    [[ -x $root/install/wallpaper.sh && -f $root/dotfiles/wallpaper-assets/rubin-ascension.sha256 ]] ||
      die 'Missing wallpaper installer or checksums.'
  fi
  for src in "${link_sources[@]}" "$root/restic/backup-paths.txt" \
    "$root"/dotfiles/{zsh/powerlevel10k/powerlevel10k.zsh-theme,pi/settings.defaults.json} \
    "$root"/dotfiles/brave-origin/defaults.json \
    "$root"/dotfiles/pi/agent/extensions/pi-changes/package-lock.json \
    "$root"/dotfiles/omarchy/plugins/nox.bar/{manifest.json,NoxBar.qml} \
    "$root"/dotfiles/omarchy/plugins/nox.workspaces/{manifest.json,Workspaces.qml,Apps.js} \
    "$root"/system/etc-keyd/{default,magic-keyboard}.conf \
    "$root/system/etc-libinput/local-overrides.quirks" \
    "$root"/system/etc-systemd/system/dotvulpix-keyd-reload.service \
    "$root"/system/etc-udev/rules.d/99-dotvulpix-keyd-reload.rules \
    "$root"/systemd/user/{dotvulpix-stay-awake-inhibit.service,omarchy-crash-watch.service.d/urgency.conf}; do
    [[ -e $src ]] || die "Missing source: $src"
    if [[ $src == "$root"/bin/* && ! -x $src ]]; then die "Not executable: $src"; fi
  done
}

validate_destinations() {
  local i dest parent
  for i in "${!link_targets[@]}"; do
    dest=${link_targets[i]}
    [[ $dest -ef ${link_sources[i]} ]] && continue
    parent=$(realpath -m -- "${dest%/*}")
    case "$parent/" in
      "$root/"* | /usr/share/omarchy/* | "$omarchy_root/"*) die "Refusing to write through parent of $dest" ;;
    esac
    if [[ ! -L $dest && $root/ == "$parent/${dest##*/}/"* ]]; then
      die "The checkout is inside managed path $dest; move it before setup."
    fi
  done
}

backup() {
  local path=$1 rel=${1#"$HOME"/}
  if [[ -z $backup_dir ]]; then
    mkdir -p -- "$state/backups"
    backup_dir=$(mktemp -d "$state/backups/$(date +%Y%m%d-%H%M%S).XXXXXX")
    log "Backups: $backup_dir"
  fi
  mkdir -p -- "$(dirname -- "$backup_dir/$rel")"
  mv -T -- "$path" "$backup_dir/$rel"
}

apply_links() {
  local i src dest
  for i in "${!link_sources[@]}"; do
    src=${link_sources[i]}
    dest=${link_targets[i]}
    # Also handles old directory links where the file is already the source.
    [[ $dest -ef $src ]] && continue
    if [[ -e $dest || -L $dest ]]; then
      log "Back up $dest"
      if ! $check; then backup "$dest"; fi
    fi
    log "Link $dest -> ${src#"$root"/}"
    if ! $check; then
      mkdir -p -- "${dest%/*}"
      ln -sT -- "$src" "$dest"
    fi
  done
}

configure_git() {
  local config=$HOME/.gitconfig overlay=$HOME/.gitconfig.local key value
  local include='~/.config/git/dotvulpix.conf'
  if [[ -f $config && ! -L $config ]] && git config --file "$config" --get-all include.path | grep -Fxq "$include"; then
    return 0
  fi
  log 'Include Git defaults without linking the writable ~/.gitconfig'
  if $check; then return 0; fi
  # Git and `omarchy setup git` write identity settings to the global file.
  # Keep it real and put any existing user overrides after our defaults.
  git config --file "$work/gitconfig" --add include.path "$include"
  if [[ -f $config ]]; then
    if [[ ! -e $overlay && ! -L $overlay ]]; then
      for key in user.name user.email user.signingkey; do
        if value=$(git config --file "$config" --get "$key"); then
          (
            umask 077
            git config --file "$overlay" "$key" "$value"
          )
        fi
      done
    fi
    if [[ ! $config -ef $root/dotfiles/git/.gitconfig ]]; then
      cat -- "$config" >>"$work/gitconfig"
    fi
  fi
  if [[ -e $config || -L $config ]]; then backup "$config"; fi
  install -m600 "$work/gitconfig" "$config"
}

restore_private() {
  local shell=$HOME/.config/omarchy/shell.json stock=$omarchy_root/config/omarchy/shell.json
  local saved='' result=0
  # The stock shell file already exists on a new install. Never move a customized one.
  if [[ -f $shell && ! -L $shell ]] && cmp -s "$shell" "$stock"; then
    backup "$shell"
    saved=$backup_dir/.config/omarchy/shell.json
  fi
  private restore || result=$?
  if [[ -n $saved && ! -e $shell && ! -L $shell ]]; then cp -p -- "$saved" "$shell"; fi
  return "$result"
}
