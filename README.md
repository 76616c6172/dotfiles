# Omarchy dotfiles

My changes on top of **stock Omarchy 4**. Git holds the public overrides and installer; `vp` backs up private files with Restic on Cloudflare R2. This is not a disk image or a complete list of every app I've ever installed.

## New laptop or desktop

Start in a terminal in your logged-in Hyprland desktop on an up-to-date Omarchy installation. Use a regular user with sudo access and a working network. Keep the checkout in a permanent location outside any backed-up folders: the installer links files from it.

```bash
git clone https://github.com/76616c6172/dotfiles.git ~/dev/dotfiles
cd ~/dev/dotfiles
./setup --public --check  # preview; no downloads, sudo, R2 or writes
```

Review the plan, then **choose one**:

- `./setup --public` installs the configuration without reading a backup. No credentials needed.
- `./setup` also restores missing files from **your own** existing [private backup](restic/README.md). Export the R2 and Restic credentials in the calling shell first. Setup never initializes a backup repository or uploads data.

Do not use `sudo ./setup`. Log out and back in for Zsh and startup programs. Check `hyprctl configerrors` and `systemctl --user --failed`.

`--check` previews packages and links; it does not test R2 or start a desktop.

**Brave Origin:** Reopen the browser after setup. Brave downloads [Proton Pass](https://chromewebstore.google.com/detail/ghmbeldphafepmbegfdlkpapadhbakde) and [Dimly](https://chromewebstore.google.com/detail/elkdfophogmfbiffkgjpomjajihklnmk) from the Web Store. Approve them if prompted under `brave://extensions` and sign in to Proton Pass yourself. A new profile gets [these defaults](dotfiles/brave-origin/defaults.json): pinned extensions, compact horizontal tabs, a minimal new tab page, Kagi search (sign in separately), and no built-in password saving. Existing profiles keep their preferences, search engine, pins and sessions. No browser profile or extension storage is imported.

**Wallpaper:** Both setup modes select [Rubin Ascension](dotfiles/ANIMATED_BACKGROUNDS.md) with Omarchy's native wallpaper engine. The complete 112-second loop is a regular Git file (60.5 MiB MP4, CRF 16). No Git LFS, separate download, render or login script. To apply just the wallpaper after pulling, run `./install/wallpaper.sh`. Use `--skip-wallpaper` to skip selection.

**Input:** The keyd layout swaps left Alt/Super, maps Caps Lock to Escape, right Shift to Ctrl and Copilot/F23 to F9. A separate USB Magic Keyboard rule preserves its modifier order.

Both setup modes mark [keyd's virtual keyboard](system/etc-libinput/local-overrides.quirks) as internal so libinput can suppress accidental touches while typing. This also applies to external keyboards routed through keyd. No touchpad daemon or `input` group membership is needed.

Setup validates the merged `/etc/libinput/local-overrides.quirks` with `libinput-tools` before installing it. Unrelated rules are preserved; an existing keyd rule or symlink is left alone. **Log out and back in or reboot** after the first installation. Reloading Hyprland's config alone doesn't reload libinput's rules.

## Before migrating from an older checkout

If you ran an older laptop setup, [remove the retired touchpad guard](deprecated/README.md#touchpad-guard) once. Updating does not stop a previously installed service or revoke permissions. The [archive](deprecated/) is for reference only; setup works without it.

Migrate any custom path list and exclusion file into `~/.config/vulpix/` **before taking a fresh backup with this checkout's `bin/vulpix-private` on the source machine**. See [private state](restic/README.md). Review `bin/vulpix-private list` first. Older snapshots may lack private backup rules or the current shell layout. Keep the old checkout: `~/.pi` and `~/.local/bin` may still point into it.

If your only Git identity is in the old `~/.gitconfig` and you haven't run setup, seed its private overlay once before backing up:

```bash
if [ ! -e ~/.gitconfig.local ]; then
  for key in user.name user.email user.signingkey; do
    if value=$(git config --get "$key"); then
      (umask 077; git config --file ~/.gitconfig.local "$key" "$value")
    fi
  done
fi
bin/vulpix-private check-env
bin/vulpix-private backup
```

## What setup owns

- [`setup`](setup) is the Bash entry point. It checks sources and credentials and limits the backup environment to the private helper. No configuration-management runtime or extra collection is needed.
- [`install/packages.sh`](install/packages.sh) uses Omarchy's package and terminal installers, including the `maplemono-nf-unhinted` and `nier-cursors-bin` AUR packages. It installs locked Pi extension dependencies. The Neovim config bootstraps LazyVim on first launch.
- [`install/files.sh`](install/files.sh) is the link manifest. It links individual commands, Pi resources and Hyprland Lua overrides, **not** whole `~/.local/bin`, `~/.pi` or `~/.config/hypr` directories. It leaves the stock `hyprland.lua` loader, per-monitor settings and unrelated files alone. A local `~/.gitconfig` includes the public defaults and `~/.gitconfig.local`.
- [`install/system.sh`](install/system.sh) installs root-owned keyd, libinput, systemd and udev files, plus the user service for stay-awake inhibition and a crash notification override. Omarchy handles power-source changes itself.
- [`install/browser.sh`](install/browser.sh) installs Brave Origin via Omarchy and selects it as the default. It registers the two Web Store extensions per user, without modifying Omarchy's flags or adding machine-wide browser policies.
- [`install/desktop.sh`](install/desktop.sh) selects Ghostty, Neovim, Nox Oscura and NieR cursors, enables [user plugins](dotfiles/omarchy/README.md), hides the dock and checks Hyprland. Pi settings are seeded or merged; credentials, trust decisions, device ID and sessions stay local. The scratchpad directory is created, not populated with notes.

Conflicting user files, directories and links are moved to a private run directory in `~/.local/state/dotvulpix/backups/`. Replaced `/etc` files get numbered backups alongside the original. This is **not** a transactional system rollback: review errors, fix the cause and rerun. Restore is missing-only except that setup makes room for a saved shell layout if the installed file is byte-identical to stock. No setup phase initializes, uploads to or prunes the backup repository.

## Updating and testing

Use `omarchy update` for the base system. After pulling changes, preview and run `./setup --public` to reconcile packages, links and services without downloading private data. Reapply edited theme files with `omarchy theme set nox-oscura`. The installer never writes to Omarchy's package tree. Use Omarchy's monitor panel for each machine.

```bash
shellcheck -x setup install/wallpaper.sh tests/setup.sh tests/stub
./tests/setup.sh
node --test tests/workspaces.test.cjs
```

The test runs as a regular user with Bash, Git, GNU coreutils/tar, jq, Python 3.11+ and Restic. It uses a disposable checkout, a local encrypted repository and fake system, package, build and desktop commands. It exercises repeat installation, collisions, credential isolation, error handling and old snapshots. It is not a substitute for testing on stock Omarchy.

## What stays private

Keep credentials, private backup rules, shell state, device IDs, project trust and sessions outside the checkout. Before pushing, check the staged paths, diff and commit email. Review any secret scanner findings: the `pi-grok` OAuth client ID is a public identifier from upstream, not a client secret.

The optional `pi-diff-review` fork, original portrait WebP, generated texture and full-size GIF are not included. Setup picks up a trusted local copy of the fork (including its lockfile) under `dotfiles/pi/agent/extensions/pi-diff-review/`. The bundled video contains the portrait; the software license does not grant rights to third-party artwork.

## Pi extensions on AgentsInTheCloud

`bin/pi-cloud` manages extension-only releases independently of app images. It is available as `pi-cloud` through its own `~/.local/bin/pi-cloud` symlink. Requires local Node 22+, Git and SSH; the target is an existing running workspace with Node/npm, `flock`, and installed **Original Pi CLI**. Builtin does not load CLI extensions.

```bash
bin/pi-cloud snapshot --output /tmp/pi-extensions.json.gz --allow-dirty
bin/pi-cloud inspect /tmp/pi-extensions.json.gz
bin/pi-cloud deploy /tmp/pi-extensions.json.gz --host root@HOST --workspace WORKSPACE_ID --yes
bin/pi-cloud status --host root@HOST --workspace WORKSPACE_ID
bin/pi-cloud check --host root@HOST --workspace WORKSPACE_ID
bin/pi-cloud rollback --host root@HOST --workspace WORKSPACE_ID --yes
```

Use the eight-character ID of any running workspace; the installation's shared home makes the selection available to all workspaces. Start a new Original Pi session, or `/reload` when idle, after an update. Running sessions are not interrupted by extension deployment.

The allowlist includes `exhash-tools`, patched `pi-tool-display`, `follow-on-type`, `notify`, and `window-title-status`. It excludes `pi-changes` (kept on the laptop only), Grok, diff-review, credentials, personal instructions, themes, unrelated settings, caches, deprecated extensions, and laptop dependencies. Snapshots contain exact source bytes, hashes, the source commit, dirty-file names, runtime assets/licenses and a pinned npm lockfile. `--allow-dirty` explicitly preserves selected uncommitted extension edits; omit it to require clean extension source. Keep the generated archive if you need to reproduce that exact uncommitted snapshot. Only runtime source/assets are selected; local extension tests and install notes remain in this repository.

Deployment holds the app's own Pi configuration lock, stages a versioned release, installs only locked runtime dependencies with install scripts disabled, and checks registration plus actual exhash read/edit/open operations against compiled Pi, offline in an isolated agent directory. It then backs up remote settings, merges only the managed package declaration, and switches the release symlink. App-managed auth/models are never copied or rewritten. Tool-display preferences are seeded once; subsequent remote UI changes are preserved. Rollback rechecks the previous release and preserves other current settings. Old snapshots and private configuration backups remain under `~/.pi/agent/nox-extensions/`; there is no automatic pruning. Protect these remote settings backups, and retain off-host backups separately.

The loader currently accepts Pi **1.1.0 and 1.2.0**. It fails visibly on an untested Pi version instead of loading version-sensitive patches. This does not pin or disable the app's independent Pi updater: review compatibility, update `packages/pi-cloud/package.json`, and validate a new snapshot for a runtime upgrade. Fullscreen-only behavior stays inactive in the app's regular terminal mode; OSC notifications depend on terminal support. Check the tooling with `node --test packages/pi-cloud/test.mjs`.
