#!/usr/bin/env bash
# Exercise a checkout with a disposable HOME and local Restic repository. No sudo or network.
set -euo pipefail
if [[ ${1:-} != --isolated ]]; then
  exec env -i PATH=/usr/bin:/bin bash "$0" --isolated
fi
((EUID != 0)) || {
  echo 'Run as a regular user.' >&2
  exit 1
}
repo=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
trap 'echo "test failed at line $LINENO" >&2' ERR
fixture=$tmp/'fresh checkout'
mkdir -p "$fixture" "$tmp/mock" "$tmp/stock/config/omarchy"
# Never copy ignored files from a live checkout. Use the checked-out versions of tracked paths.
# Setup must work even when the entire historical archive is absent.
(cd "$repo" && git ls-files -z -- ':!deprecated/' | while IFS= read -r -d '' f; do
  if [[ -e $f || -L $f ]]; then printf '%s\0' "$f"; fi
done | tar -cf - --no-recursion --null -T -) | tar -xf - -C "$fixture"
cd "$tmp"
setup=$fixture/setup
vp=$fixture/bin/vulpix-private
export PATH="$tmp/mock:$PATH" HOME="$tmp/source" OMARCHY_PATH="$tmp/stock" HYPRLAND_INSTANCE_SIGNATURE=fixture
export TEST_LOG=$tmp/log
for cmd in sudo systemctl omarchy omarchy-shell omarchy-pkg-add-curated gsettings hyprctl pacman keyd libinput npm node ghostty uv awww owe; do
  ln -s "$repo/tests/stub" "$tmp/mock/$cmd"
done
mkdir -p "$HOME/.config/omarchy" "$HOME/.ssh" "$HOME/.pi/agent" "$HOME/Documents"
printf 'original' >"$HOME/.ssh/demo"
printf 'source' >"$HOME/.pi/agent/auth.json"
printf '{"private":true,"dock":{"visibility":"hidden"}}' >"$HOME/.config/omarchy/shell.json"
touch "$HOME/Documents/keep" "$HOME/Documents/excluded"
cp "$fixture/restic/backup-paths.txt" "$tmp/defaults"
"$vp" add "$HOME/Documents" >/dev/null
# Verify the shipped MP4 and simulate a backup containing the older compact version.
backgrounds=.config/omarchy/backgrounds/nox-oscura
assets=$fixture/dotfiles/wallpaper-assets
mp4=rubin-ascension.mp4
compact=rubin-ascension-compact.mp4
gif=rubin-ascension.gif
[[ -s $assets/$mp4 && $(stat -c %s "$assets/$mp4") -lt $((100 * 1024 * 1024)) ]]
(cd "$assets" && sha256sum --check --ignore-missing --status rubin-ascension.sha256)
printf 'previous compact video' >"$compact"
printf 'animation' >"$gif"
sha256sum "$compact" "$gif" >>"$assets/rubin-ascension.sha256"
install -Dm600 "$compact" "$HOME/$backgrounds/$mp4"
"$vp" add "$HOME/$backgrounds/$mp4" >/dev/null
cmp "$tmp/defaults" "$fixture/restic/backup-paths.txt"
printf '%s\n' "\$HOME/Documents/excluded" >"$HOME/.config/vulpix/exclude.txt"
chmod 700 "$HOME/.ssh"
export RESTIC_REPOSITORY=$tmp/restic RESTIC_PASSWORD=fixture R2_ACCOUNT_ID=fixture R2_BUCKET_NAME=fixture R2_ACCESS_KEY=fixture R2_SECRET_ACCESS_KEY=fixture
restic init -q
"$vp" backup >"$tmp/backup.log"

export HOME="$tmp/other user"
"$setup" --check >"$tmp/plan"
[[ ! -e $HOME && ! -e $TEST_LOG ]]
grep -Fq 'native wallpaper: true' "$tmp/plan"
grep -Fq 'Brave Origin' "$tmp/plan"
grep -Fq 'no download or render' "$tmp/plan"
grep -Fq 'libinput-tools' "$tmp/plan"
grep -Fq '/etc/libinput/local-overrides.quirks' "$tmp/plan"
grep -Fq 'nox.workspaces' "$tmp/plan"
grep -Fq 'nox.bar' "$tmp/plan"
if grep -Ei 'awww|chromium|omarchy-subtle-bg|hypr-icons|touchpad|input group|deprecated/' "$tmp/plan" ||
  grep -E 'omarchy-subtle-bg|hypr-icons' "$fixture/dotfiles/hypr/autostart.lua"; then exit 1; fi
for option in --invalid --touchpad={auto,on,off}; do
  if "$setup" --check "$option" &>/dev/null; then exit 1; fi
done
mkdir -p "$HOME/.config/"{hypr,omarchy} "$HOME/.local/bin" "$HOME/.pi/agent/sessions"
printf 'stock loader' >"$HOME/.config/hypr/hyprland.lua"
printf '{"stock":true}' >"$OMARCHY_PATH/config/omarchy/shell.json"
cp "$OMARCHY_PATH/config/omarchy/shell.json" "$HOME/.config/omarchy/"
printf 'original binding' >"$HOME/.config/hypr/bindings.lua"
printf '{"deviceId":"local","packages":["other"]}' >"$HOME/.pi/agent/settings.json"
printf '[user]\n name = Local\n' >"$HOME/.gitconfig"
touch "$HOME/.local/bin/unrelated" "$HOME/.pi/agent/sessions/local"
ln -s missing "$HOME/.zshrc"
if env -u RESTIC_PASSWORD "$setup" --skip-wallpaper &>/dev/null; then exit 1; fi
mkdir -p "$HOME/.config/nvim"
mv "$fixture" "$HOME/.config/nvim/checkout"
if "$HOME/.config/nvim/checkout/setup" --public --skip-wallpaper &>"$tmp/nested.log"; then exit 1; fi
grep -q 'checkout is inside managed path' "$tmp/nested.log"
mv "$HOME/.config/nvim/checkout" "$fixture"
[[ ! -e $TEST_LOG ]]

# A failed unlock must not take the stock shell config or overwrite any user files.
bad=$tmp/bad
mkdir -p "$bad/.config/"{hypr,omarchy}
touch "$bad/.config/hypr/hyprland.lua"
cp "$OMARCHY_PATH/config/omarchy/shell.json" "$bad/.config/omarchy/"
if HOME="$bad" RESTIC_PASSWORD=wrong "$setup" --skip-wallpaper &>"$tmp/bad.log"; then exit 1; fi
cmp "$OMARCHY_PATH/config/omarchy/shell.json" "$bad/.config/omarchy/shell.json"
[[ ! -e $bad/.local/bin && ! -e $bad/.ssh ]]
brave=$HOME/.config/BraveSoftware/Brave-Origin
mkdir -p "$brave/Default"
printf '%s\n' '{"browser":{"custom_chrome_frame":false}}' >"$brave/Default/Preferences"
mkdir -p "$HOME/.local/state/omarchy/current"
ln -s "$HOME/$backgrounds/$mp4" "$HOME/.local/state/omarchy/current/background"
"$setup" >"$tmp/first.log"
grep -Fxq 'omarchy default browser brave-origin' "$TEST_LOG"
workspace_plugin=$HOME/.config/omarchy/plugins/nox.workspaces
[[ $workspace_plugin -ef $fixture/dotfiles/omarchy/plugins/nox.workspaces ]]
jq -e '.omarchy.clonedFrom == "omarchy.workspaces"' "$workspace_plugin/manifest.json" >/dev/null
grep -Fxq 'omarchy plugin enable nox.workspaces' "$TEST_LOG"
grep -Fxq 'omarchy plugin enable nox.active-window --after nox.workspaces' "$TEST_LOG"
[[ $HOME/.config/omarchy/plugins/nox.bar -ef $fixture/dotfiles/omarchy/plugins/nox.bar ]]
jq -e '.bar.id == "nox.bar"' "$HOME/.config/omarchy/shell.json" >/dev/null
grep -Fxq 'omarchy bar use nox.bar' "$TEST_LOG"
ids=(ghmbeldphafepmbegfdlkpapadhbakde elkdfophogmfbiffkgjpomjajihklnmk)
for id in "${ids[@]}"; do
  registration="$brave/External Extensions/$id.json"
  [[ -f $registration && ! -L $registration ]]
  jq -e '. == {external_update_url:"https://clients2.google.com/service/update2/crx"}' "$registration" >/dev/null
done
[[ ! -L $brave/Default/Preferences && ! -L $brave/'Local State' ]]
jq -e --arg pass "${ids[0]}" --arg dimly "${ids[1]}" '
  .extensions.pinned_extensions == [$pass, $dimly] and .browser.custom_chrome_frame == false and
  .credentials_enable_service == false and .default_search_provider_data.template_url_data.url == "https://kagi.com/search?q={searchTerms}"' \
  "$brave/Default/Preferences" >/dev/null
jq -e '.brave.tabs.compact_horizontal_tabs' "$brave/Local State" >/dev/null
movie=$HOME/$backgrounds/$mp4
# A restored compact version is upgraded and reloaded even at the same path.
cmp "$assets/$mp4" "$movie"
grep -Fxq 'owe refresh' "$TEST_LOG"
grep -Fxq 'systemctl --user enable --now owed.service' "$TEST_LOG"
grep -Fxq "omarchy theme bg set $movie" "$TEST_LOG"
[[ ! -L $HOME/.pi && ! -L $HOME/.local/bin ]]
[[ -e $HOME/.pi/agent/sessions/local && -e $HOME/.local/bin/unrelated ]]
[[ $(<"$HOME/.config/hypr/hyprland.lua") == 'stock loader' ]]
[[ $HOME/.config/hypr/bindings.lua -ef $fixture/dotfiles/hypr/bindings.lua ]]
[[ $HOME/.local/bin/vulpix-private -ef $vp && $HOME/.zshrc -ef $fixture/dotfiles/zsh/.zshrc ]]
[[ ! -L $HOME/.gitconfig && $(git config --get user.name) == Local && $(git config --get core.editor) == nvim ]]
git config --global user.name Updated
[[ $(git config --get user.name) == Updated ]]
if git config --file "$fixture/dotfiles/git/config" --get user.name >/dev/null; then exit 1; fi
[[ -f $HOME/.gitconfig.local && ! -L $HOME/.gitconfig.local ]]
[[ $(<"$HOME/.pi/agent/auth.json") == source && ! -e $fixture/dotfiles/pi/agent/auth.json ]]
jq -e '.deviceId == "local" and .packages == ["other"]' "$HOME/.pi/agent/settings.json" >/dev/null
jq -e '.private' "$HOME/.config/omarchy/shell.json" >/dev/null
[[ -e $HOME/Documents/keep && ! -e $HOME/Documents/excluded ]]
[[ $(stat -c %a "$HOME/.config/vulpix/backup-paths.txt") == 600 ]]
"$vp" list | grep -Fxq \~/Documents
cmp "$HOME/.config/vulpix/exclude.txt" "$tmp/source/.config/vulpix/exclude.txt"
# Even a recovery overwrite must preserve the local selection of private paths.
printf '# Local policy\n' >>"$HOME/.config/vulpix/backup-paths.txt"
[[ $(stat -c %a "$HOME/.ssh") == 700 ]]
backups=$HOME/.local/state/dotvulpix/backups
runs=("$backups"/*)
[[ ${#runs[@]} == 1 && -L ${runs[0]}/.zshrc && $(<"${runs[0]}/.config/hypr/bindings.lua") == 'original binding' ]]
printf 'edited' >"$HOME/.ssh/demo"
printf '{"custom":true}' >"$brave/Default/Preferences"
printf '{"changed":true}' >"$brave/Local State"
printf '{"local":true}' >"$registration"
"$setup" --skip-wallpaper >"$tmp/second.log"
[[ $(grep -Fxc 'omarchy bar use nox.bar' "$TEST_LOG") == 1 ]]
jq -e '. == {custom:true}' "$brave/Default/Preferences" >/dev/null
jq -e '. == {changed:true}' "$brave/Local State" >/dev/null
jq -e '. == {local:true}' "$registration" >/dev/null
[[ $(grep -Fxc 'omarchy default browser brave-origin' "$TEST_LOG") == 1 ]]
[[ $(grep -c '^omarchy theme bg set ' "$TEST_LOG") == 1 ]]
[[ $(grep -c 'owed.service' "$TEST_LOG") == 1 ]]
[[ $(<"$HOME/.ssh/demo") == edited ]]
runs=("$backups"/*)
[[ ${#runs[@]} == 1 && $(grep -c '^npm ci' "$TEST_LOG") == 1 ]]
if "$vp" add "$HOME/.config/git/dotvulpix.conf" &>/dev/null; then exit 1; fi
"$vp" restore --overwrite >"$tmp/overwrite.log"
grep -q '^# Local policy' "$HOME/.config/vulpix/backup-paths.txt"
[[ $(<"$HOME/.ssh/demo") == original ]]

# A privately supplied extension remains usable without publishing its source.
review=$fixture/dotfiles/pi/agent/extensions/pi-diff-review
mkdir -p "$review"
printf '{}\n' >"$review/package.json"
printf '{}\n' >"$review/package-lock.json"
rm "$movie"
# Re-running setup with a third-party bar preserves that selection.
printf '%s\n' '{"bar":{"id":"other.bar"},"dock":{"visibility":"hidden"}}' >"$HOME/.config/omarchy/shell.json"
env -u RESTIC_PASSWORD "$setup" --public &>"$tmp/public.log"
jq -e '.bar.id == "other.bar"' "$HOME/.config/omarchy/shell.json" >/dev/null
[[ $HOME/.pi/agent/extensions/pi-diff-review -ef $review ]]
jq -e '.packages == ["other", "./extensions/pi-diff-review"]' "$HOME/.pi/agent/settings.json" >/dev/null
# Neither setup mode may install the old guard, probe input devices or grant input access.
for path in .local/bin/{hypr-touchpad-guard,omarchy-subtle-bg,hypr-icons} .local/share/dotvulpix/bin/{hypr-touchpad-guard,hypr-icons} \
  .config/systemd/user/hypr-touchpad-guard.service .config/hypr-touchpad-guard; do
  [[ ! -e $HOME/$path && ! -L $HOME/$path ]]
done
if grep -E 'hypr-touchpad-guard|usermod .*input|hyprctl .*devices|/deprecated/' "$TEST_LOG"; then exit 1; fi
[[ $(grep -Fxc 'omarchy plugin enable nox.workspaces' "$TEST_LOG") == 1 ]]
grep -Fxq 'systemctl --user enable dotvulpix-stay-awake-inhibit.service' "$TEST_LOG"
if SIMULATE_ERROR=1 "$setup" --public --skip-wallpaper &>"$tmp/invalid.log"; then exit 1; fi
grep -q 'Hyprland reported configuration errors' "$tmp/invalid.log"

# A public install uses the real Git asset without LocalSend, private state or a renderer.
[[ $(grep -Fxc "omarchy theme bg set $movie" "$TEST_LOG") == 2 ]]
[[ -f $movie && ! -L $movie && $(stat -c %a "$movie") == 600 ]]
cmp "$movie" "$assets/$mp4"
[[ ! -e $HOME/Downloads ]]
installed_inode=$(stat -c %i "$movie")
"$setup" --public >"$tmp/reuse.log"
[[ $(grep -Fxc "omarchy theme bg set $movie" "$TEST_LOG") == 3 ]]
[[ $(stat -c %i "$movie") == "$installed_inode" && $(grep -Fxc 'owe refresh' "$TEST_LOG") == 1 ]]
if grep -Eq '^(uv |awww|omarchy plugin disable omarchy.background)' "$TEST_LOG"; then exit 1; fi

# A conflicting user file or broken checkout must leave the current background alone.
printf 'user file' >"$movie"
"$setup" --public &>"$tmp/conflict.log"
[[ $(<"$movie") == 'user file' ]]
grep -Fq 'checksum mismatch' "$tmp/conflict.log"
rm "$movie"
printf 'truncated' >"$assets/$mp4"
"$setup" --public &>"$tmp/corrupt.log"
[[ ! -e $movie ]]
grep -Fq 'checksum mismatch' "$tmp/corrupt.log"
rm "$assets/$mp4"
"$setup" --public &>"$tmp/offline.log"
grep -Fq 'Wallpaper unavailable' "$tmp/offline.log"
grep -Fq './install/wallpaper.sh' "$tmp/offline.log"
[[ $(grep -c '^omarchy theme bg set ' "$TEST_LOG") == 3 ]]

# An older cache key and missing texture don't prevent native GIF playback.
cache=$HOME/.cache/omarchy-subtle-bg/starfield/rubin-ascension
mkdir -p "$cache"
cp "$gif" "$cache/1440x900-25fps-112s-old.gif"
"$setup" --public >"$tmp/migrate.log"
cmp "$gif" "$HOME/$backgrounds/$gif"
grep -Fxq "omarchy theme bg set $HOME/$backgrounds/$gif" "$TEST_LOG"
# The same file received under its original name needs neither a rename nor a render.
rm "$HOME/$backgrounds/$gif"
mkdir -p "$HOME/Downloads"
mv "$cache/1440x900-25fps-112s-old.gif" "$HOME/Downloads/"
env -i PATH="$PATH" HOME="$HOME" TEST_LOG="$TEST_LOG" "$fixture/install/wallpaper.sh"
cmp "$gif" "$HOME/$backgrounds/$gif"
rm "$HOME/Downloads/1440x900-25fps-112s-old.gif"
env -i PATH="$PATH" HOME="$HOME" TEST_LOG="$TEST_LOG" "$fixture/install/wallpaper.sh"
[[ $(grep -Fxc "omarchy theme bg set $HOME/$backgrounds/$gif" "$TEST_LOG") == 3 ]]
[[ ! -e $HOME/.local/state/omarchy-subtle-bg ]]

# Only migrate the grouped Nox layout; keep the clock fixed on subsequent runs.
(
  # shellcheck source=install/desktop.sh
  source "$fixture/install/desktop.sh"
  omarchy() { printf '%s\n' "$*"; }
  bar=$tmp/bar.json
  printf '%s\n' '{"bar":{"id":"nox.bar","layout":{"center":[{"id":"omarchy.clock","format":"HH:mm"}],
    "centerEnd":[{"id":"omarchy.elsewhen"},{"id":"omarchy.weather"},{"id":"omarchy.system-update"}]}}}' >"$bar"
  [[ -z $(center_bar_clock "$bar") ]]
  jq '.bar.layout |= (.center += .centerEnd[:2] | .centerEnd = .centerEnd[2:])' "$bar" >"$tmp/grouped.json"
  [[ $(center_bar_clock "$tmp/grouped.json") == $'bar move omarchy.elsewhen --section centerEnd --index 0\nbar move omarchy.weather --after omarchy.elsewhen' ]]
  jq '.bar.layout.centerEnd += [{id:"custom.widget"}]' "$tmp/grouped.json" >"$tmp/custom.json"
  jq '.bar.id = "other.bar"' "$tmp/grouped.json" >"$tmp/other.json"
  [[ -z $(center_bar_clock "$tmp/custom.json") && -z $(center_bar_clock "$tmp/other.json") ]]
)

# Exercise the shared libinput file without reading or installing into the host's /etc.
(
  # This direct helper call bypasses setup's credential isolation.
  unset RESTIC_REPOSITORY RESTIC_PASSWORD R2_ACCOUNT_ID R2_BUCKET_NAME R2_ACCESS_KEY R2_SECRET_ACCESS_KEY
  # shellcheck source=install/system.sh
  source "$fixture/install/system.sh"
  root=$fixture work=$tmp/quirks-stage
  file=$tmp/etc/libinput/local-overrides.quirks
  log() { :; }
  die() { echo "$*" >&2; exit 1; }
  sudo() {
    [[ $1 == install && ${!#} == "$file" ]] || exit 1
    install -DT --backup=numbered -m644 -- "${@: -2}"
  }
  install_keyd_quirk "$file"
  cmp "$fixture/system/etc-libinput/local-overrides.quirks" "$file"
  grep -Fxq 'MatchName=keyd*keyboard' "$file"
  grep -Fxq 'AttrKeyboardIntegration=internal' "$file"
  install_keyd_quirk "$file"
  [[ ! -e $file.~1~ ]]

  printf '[Another keyboard]\nMatchName=Another keyboard\nAttrKeyboardIntegration=external' >"$file"
  cp "$file" "$tmp/original"
  if (SIMULATE_BAD_QUIRK=1 install_keyd_quirk "$file") 2>"$tmp/invalid-quirk.log"; then exit 1; fi
  grep -Fq 'Invalid libinput rules' "$tmp/invalid-quirk.log"
  cmp "$file" "$tmp/original"
  install_keyd_quirk "$file"
  cmp "$file.~1~" "$tmp/original"
  grep -Fxq 'AttrKeyboardIntegration=external' "$file"
  install_keyd_quirk "$file"
  [[ $(grep -Fxc 'AttrKeyboardIntegration=internal' "$file") == 1 && ! -e $file.~2~ ]]

  printf '[Custom]\nMatchName=keyd virtual keyboard\nAttrKeyboardIntegration=external\n' >"$file"
  install_keyd_quirk "$file"
  [[ ! -e $file.~2~ ]]
  ln -sf "$tmp/original" "$file"
  install_keyd_quirk "$file"
  [[ -L $file ]]
  cmp "$file" "$file.~1~"
)

# An older snapshot used absolute checkout paths. Only migrate Pi auth, never executables.
legacy=$tmp/old/dev/dotvulpix
mkdir -p "$legacy/dotfiles/pi/agent" "$legacy/bin"
printf 'legacy' >"$legacy/dotfiles/pi/agent/auth.json"
touch "$legacy/bin/untrusted"
restic backup -q --tag dotvulpix-private "$legacy/dotfiles/pi/agent/auth.json" "$legacy/bin"
export HOME=$tmp/new
mkdir "$HOME"
"$vp" restore >"$tmp/legacy.log"
[[ $(<"$HOME/.pi/agent/auth.json") == legacy && ! -e $HOME/dev ]]
rm "$HOME/.pi/agent/auth.json"
mv "$HOME/.pi" "$HOME/prev"
ln -s "$fixture/dotfiles/pi" "$HOME/.pi"
if "$vp" restore &>/dev/null; then exit 1; fi
[[ ! -e $fixture/dotfiles/pi/agent/auth.json ]]
printf 'ok: archive-free checkout, dry run, repeat installs, native input and portable Restic restore\n'
