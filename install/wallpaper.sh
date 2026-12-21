#!/usr/bin/env bash
# Select the bundled loop without running the full installer. Omarchy owns playback.
set -euo pipefail
assets=$(dirname -- "$(realpath -- "${BASH_SOURCE[0]}")")/../dotfiles/wallpaper-assets
sums=$assets/rubin-ascension.sha256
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
    if ! grep -Eq "^${digest%% *}  .+[.]${ext}$" "$sums"; then
      printf 'Wallpaper checksum mismatch: %s\n' "$src" >&2
      if [[ $src == "$target" ]]; then break; fi
      continue
    fi
    # Only upgrade a regular file matching the previous release, never a user symlink.
    upgrade=false
    if [[ $src == "$target" && $ext == mp4 && ! -L $target && -f $assets/$name ]] &&
      grep -Fxq "${digest%% *}  rubin-ascension-compact.mp4" "$sums"; then
      src=$assets/$name
      upgrade=true
    fi
    if [[ $src != "$target" ]]; then
      # Never publish an incomplete copy or replace an existing user file.
      [[ $(realpath -m -- "$dir") == "$dir" ]] || { echo "Refusing to write through a symlink: $dir" >&2; exit 1; }
      mkdir -p -- "$dir"
      tmp=$(mktemp "$dir/.rubin-ascension.XXXXXXXX")
      trap 'rm -f -- "$tmp"' EXIT
      cp --reflink=auto -- "$src" "$tmp"
      staged=$(sha256sum <"$tmp")
      if $upgrade; then
        # Verify the replacement and recheck the old file before the atomic swap.
        grep -Fxq "${staged%% *}  $name" "$sums" || { echo "Wallpaper checksum mismatch: $src" >&2; exit 1; }
        [[ ! -L $target && $(sha256sum <"$target") == "$digest" ]] || exit 1
        mv -T -- "$tmp" "$target"
      else
        [[ $staged == "$digest" ]] || exit 1
        ln -T -- "$tmp" "$target"
      fi
    fi
    systemctl --user enable --now owed.service
    omarchy theme bg set "$target"
    # Selecting an unchanged path alone leaves the old video open in OWE.
    if $upgrade && [[ $target -ef $HOME/.local/state/omarchy/current/background ]]; then
      owe refresh >/dev/null
    fi
    exit 0
  done
done

printf 'Wallpaper unavailable. Check dotfiles/wallpaper-assets/rubin-ascension.mp4 and rerun ./install/wallpaper.sh\n' >&2
exit 1
