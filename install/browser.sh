# shellcheck shell=bash
# Never link a writable browser profile into the checkout or copy one between machines.
configure_brave() {
  local data=${XDG_CONFIG_HOME:-$HOME/.config}/BraveSoftware/Brave-Origin
  local defaults=$root/dotfiles/brave-origin/defaults.json
  local prefs=$data/Default/Preferences state_file="$data/Local State" path id

  for path in "$data/Default" "$data/External Extensions"; do
    case "$(realpath -m -- "$path")/" in
      "$root/"* | /usr/share/omarchy/* | "$omarchy_root/"*) die "Unsafe Brave Origin profile: $path" ;;
    esac
  done

  # The curated installer also sets up Omarchy's flags, native hosts and theme.
  # Install synchronously: setting a missing browser as default opens another terminal.
  if ! command -v brave-origin >/dev/null; then
    omarchy install browser brave-origin
    command -v brave-origin >/dev/null || die 'Brave Origin installation failed.'
  fi

  # Omarchy may have created a one-line title-bar seed. Otherwise, once Brave
  # owns either file, leave both alone (including while the browser is running).
  if [[ ! -e $state_file && ! -L $state_file && ! -L $data/SingletonLock && ! -L $prefs ]] &&
    { [[ ! -e $prefs ]] || cmp -s "$prefs" <(printf '%s\n' '{"browser":{"custom_chrome_frame":false}}'); }; then
    log 'Seeding a new Brave Origin profile with Kagi and compact tabs'
    jq -ce '.preferences' "$defaults" >"$work/brave-preferences"
    jq -ce '.local_state' "$defaults" >"$work/brave-state"
    install -Dm600 -T "$work/brave-preferences" "$prefs"
    install -Dm600 -T "$work/brave-state" "$state_file"
  fi

  # Linux Chromium's per-user Web Store registrations work in Origin. No
  # system-wide forced extensions, unpacked code, or access to extension data.
  printf '%s\n' '{"external_update_url":"https://clients2.google.com/service/update2/crx"}' >"$work/brave-extension"
  jq -er '.preferences.extensions.pinned_extensions[]' "$defaults" >"$work/brave-ids"
  while IFS= read -r id; do
    [[ $id =~ ^[a-p]{32}$ ]] || die 'Invalid Brave extension ID'
    path="$data/External Extensions/$id.json"
    if [[ ! -e $path && ! -L $path ]]; then
      install -Dm600 -T "$work/brave-extension" "$path"
      log "Registered Web Store extension $id; (re)open Brave Origin to finish installation."
    fi
  done <"$work/brave-ids"

  if [[ $(omarchy default browser) != brave-origin ]]; then
    omarchy default browser brave-origin
    [[ $(omarchy default browser) == brave-origin ]] || die 'Could not set Brave Origin as default.'
  fi
}
