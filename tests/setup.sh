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
(cd "$repo" && git ls-files -z | while IFS= read -r -d '' f; do
  if [[ -e $f || -L $f ]]; then printf '%s\0' "$f"; fi
done | tar -cf - --no-recursion --null -T -) | tar -xf - -C "$fixture"
cd "$tmp"
setup=$fixture/setup
vp=$fixture/bin/vulpix-private
export PATH="$tmp/mock:$PATH" HOME="$tmp/source" OMARCHY_PATH="$tmp/stock" HYPRLAND_INSTANCE_SIGNATURE=fixture
export TEST_LOG=$tmp/log
for cmd in sudo systemctl omarchy omarchy-shell omarchy-pkg-add-curated gsettings hyprctl pacman keyd go npm node ghostty uv; do
  ln -s "$repo/tests/stub" "$tmp/mock/$cmd"
done
mkdir -p "$HOME/.config/omarchy" "$HOME/.ssh" "$HOME/.pi/agent" "$HOME/Documents"
printf 'original' >"$HOME/.ssh/demo"
printf 'source' >"$HOME/.pi/agent/auth.json"
printf '{"private":true,"dock":{"visibility":"hidden"}}' >"$HOME/.config/omarchy/shell.json"
touch "$HOME/Documents/keep" "$HOME/Documents/excluded"
cp "$fixture/restic/backup-paths.txt" "$tmp/defaults"
"$vp" add "$HOME/Documents" >/dev/null
cmp "$tmp/defaults" "$fixture/restic/backup-paths.txt"
printf '%s\n' "\$HOME/Documents/excluded" >"$HOME/.config/vulpix/exclude.txt"
chmod 700 "$HOME/.ssh"
export RESTIC_REPOSITORY=$tmp/restic RESTIC_PASSWORD=fixture R2_ACCOUNT_ID=fixture R2_BUCKET_NAME=fixture R2_ACCESS_KEY=fixture R2_SECRET_ACCESS_KEY=fixture
restic init -q
"$vp" backup >"$tmp/backup.log"

export HOME="$tmp/other user"
"$setup" --check >"$tmp/plan"
[[ ! -e $HOME && ! -e $TEST_LOG ]]
grep -Fq 'render wallpaper: true' "$tmp/plan"
grep -Fq 'Brave Origin' "$tmp/plan"
"$fixture/bin/omarchy-subtle-bg" start-rubin-ascension 25
[[ ! -e $HOME && ! -e $TEST_LOG ]]
# Never launch a real wallpaper daemon from this test. Exercise generation separately.
mv "$fixture/bin/omarchy-subtle-bg" "$fixture/bin/test-generator"
ln -s "$repo/tests/stub" "$fixture/bin/omarchy-subtle-bg"
if "$setup" --invalid &>/dev/null; then exit 1; fi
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
"$setup" >"$tmp/first.log"
grep -Fxq 'omarchy default browser brave-origin' "$TEST_LOG"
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
grep -Fxq 'omarchy-subtle-bg generate-rubin-ascension 25' "$TEST_LOG"
grep -Fxq 'omarchy-subtle-bg start-rubin-ascension 25' "$TEST_LOG"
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
[[ ! -e $HOME/.config/systemd/user/hypr-touchpad-guard.service ]]
printf 'edited' >"$HOME/.ssh/demo"
printf '{"custom":true}' >"$brave/Default/Preferences"
printf '{"changed":true}' >"$brave/Local State"
printf '{"local":true}' >"$registration"
"$setup" --skip-wallpaper >"$tmp/second.log"
jq -e '. == {custom:true}' "$brave/Default/Preferences" >/dev/null
jq -e '. == {changed:true}' "$brave/Local State" >/dev/null
jq -e '. == {local:true}' "$registration" >/dev/null
[[ $(grep -Fxc 'omarchy default browser brave-origin' "$TEST_LOG") == 1 ]]
[[ $(grep -c '^omarchy-subtle-bg ' "$TEST_LOG") == 2 ]]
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
env -u RESTIC_PASSWORD SIMULATE_TOUCHPAD=1 "$setup" --public &>"$tmp/public.log"
[[ $HOME/.pi/agent/extensions/pi-diff-review -ef $review ]]
jq -e '.packages == ["other", "./extensions/pi-diff-review"]' "$HOME/.pi/agent/settings.json" >/dev/null
[[ -x $HOME/.local/share/dotvulpix/bin/hypr-touchpad-guard ]]
grep -q 'enable hypr-touchpad-guard.service' "$TEST_LOG"
if SIMULATE_ERROR=1 "$setup" --public --skip-wallpaper &>"$tmp/invalid.log"; then exit 1; fi
grep -q 'Hyprland reported configuration errors' "$tmp/invalid.log"

# Both installs requested the wallpaper, but uv prepared and rendered it only once.
[[ $(grep -c '^uv run ' "$TEST_LOG") == 2 ]]
grep -Fq 'reusing validated v28 cache' "$tmp/public.log"
# An offline first run must not attempt playback or break the rest of setup.
rm "$fixture/dotfiles/wallpaper-assets/rubin-portrait-data.js"
SIMULATE_OFFLINE=1 "$setup" --public --touchpad=on &>"$tmp/offline.log"
grep -Fq 'Wallpaper unavailable' "$tmp/offline.log"
grep -Fq 'omarchy-subtle-bg generate-rubin-ascension 25 && omarchy-subtle-bg start-rubin-ascension 25' "$tmp/offline.log"
[[ $(grep -c '^omarchy-subtle-bg start-' "$TEST_LOG") == 2 ]]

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
printf 'ok: clean checkout, dry run, two installs, laptop/desktop and portable Restic restore\n'
