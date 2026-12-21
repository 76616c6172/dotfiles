#!/usr/bin/env bash
# Select the bundled loop without running the full installer. Omarchy owns playback.
set -euo pipefail
assets=$(dirname -- "$(realpath -- "${BASH_SOURCE[0]}")")/../dotfiles/wallpaper-assets
dir=$HOME/.config/omarchy/backgrounds/nox-oscura
cache=${XDG_CACHE_HOME:-$HOME/.cache}/omarchy-subtle-bg/starfield/rubin-ascension

# Prefer an installed copy, then the bundled MP4. Older transfers still work offline.
for ext in mp4 gif; do
  name=rubin-ascension.$ext
  target=$dir/$name
  candidates=("$target" "$assets/$name" "$HOME/Downloads/$name")
  if [[ $ext == gif ]]; then
    candidates+=("$HOME/Downloads"/*-25fps-112s-*.gif "$cache"/*-25fps-112s-*.gif)
  fi
  for src in "${candidates[@]}"; do
    [[ -f $src ]] || continue
    digest=$(sha256sum <"$src")
    # Both the Git encode and the original high-quality MP4 may be installed under the same name.
    if ! grep -Eq "^${digest%% *}  .+[.]${ext}$" "$assets/rubin-ascension.sha256"; then
      printf 'Wallpaper checksum mismatch: %s\n' "$src" >&2
      if [[ $src == "$target" ]]; then break; fi
      continue
    fi
    if [[ $src != "$target" ]]; then
      # Never publish an incomplete copy or replace an existing user file.
      [[ $(realpath -m -- "$dir") == "$dir" ]] || { echo "Refusing to write through a symlink: $dir" >&2; exit 1; }
      mkdir -p -- "$dir"
      tmp=$(mktemp "$dir/.rubin-ascension.XXXXXXXX")
      trap 'rm -f -- "$tmp"' EXIT
      cp --reflink=auto -- "$src" "$tmp"
      [[ $(sha256sum <"$tmp") == "$digest" ]] || exit 1
      ln -T -- "$tmp" "$target"
    fi
    systemctl --user enable --now owed.service
    omarchy theme bg set "$target"
    exit 0
  done
done

printf 'Wallpaper unavailable. Check dotfiles/wallpaper-assets/rubin-ascension.mp4 and rerun ./install/wallpaper.sh\n' >&2
exit 1
