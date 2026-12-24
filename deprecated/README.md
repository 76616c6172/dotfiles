# Retired files

Paths here mirror the old checkout. Nothing under `deprecated/` is required by `setup`. Do not add this directory to `PATH` or link its contents into your home.

- The [wallpaper gallery](index.html), [renderers](dotfiles/ANIMATED_BACKGROUNDS.md), tests and overlay helpers were superseded by [native MP4 playback](../dotfiles/ANIMATED_BACKGROUNDS.md). Generating new media is not part of setup.
- The original workspace clone and `hypr-icons` Go renamer are historical. The [new workspace widget](../dotfiles/omarchy/README.md) uses the current Omarchy bar and live window model. No workspace renaming is needed.
- `dotfiles/zsh/cloud.zsh` was a standalone profile, not used by the laptop or Pi extension deployment. The Neovim example returned an empty plugin list.

## Touchpad guard

The [retired daemon](packages/hypr-touchpad-guard-go/README.md) read raw keyboard events and grabbed the touchpad exclusively. New installations rely on Hyprland and libinput. **There is no automatic uninstall.**

On a laptop that used the old Bash installer, paste this as the desktop user, not root. It also works if you already disabled the service. It removes the optional `config.env`; save it first if needed. It leaves keyd, Hyprland settings, unrelated files and old whole-directory checkout links alone.

```bash
(
  set -e
  g=hypr-touchpad-guard
  units="$HOME/.config/systemd/user"
  if [[ -f $units/$g.service ]] || systemctl --user is-active --quiet "$g.service"; then
    systemctl --user disable --now "$g.service"
  fi
  systemctl --user reset-failed "$g.service" 2>/dev/null || :
  rm -f -- "$units/$g.service" "$units/graphical-session.target.wants/$g.service" \
    "$HOME/.local/share/dotvulpix/bin/$g"
  if [[ -L $HOME/.local/bin/$g && ! -L $HOME/.local/bin ]]; then rm -- "$HOME/.local/bin/$g"; fi
  if [[ ! -L $HOME/.config/$g ]]; then
    rm -f -- "$HOME/.config/$g/config.env"
    rmdir -- "$HOME/.config/$g" 2>/dev/null || :
  fi
  systemctl --user daemon-reload
)
```

The old installer added `input` only if you weren't already a member. It didn't record the previous state. **Only if the guard was the sole reason for membership**, run `sudo gpasswd -d "$(id -un)" input` and reboot to drop the old permissions from all processes. Do not delete the group. Check with `id -nG` after login.

## Other old links

After updating, the old wallpaper and workspace commands may be dangling links. From the repository root, remove only broken links that still point to this checkout:

```bash
(
  for old in bin/omarchy-subtle-bg bin/hypr-icons; do
    link="$HOME/.local/$old"
    if [[ -L $link && ! -e $link && $(readlink -- "$link") == "$(pwd -P)/$old" ]]; then
      rm -- "$link"
    fi
  done
)
```
