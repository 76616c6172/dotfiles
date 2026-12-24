# dotfiles

- Personal overrides for Omarchy 4 on Arch. Stay Omarchy-native: use the `omarchy` CLI and user overrides, never edit `/usr/share/omarchy` or `~/.local/share/omarchy`.
- Edit repo sources rather than live symlinks. `setup` orchestrates Bash phases in `install/`: link manifest and backups in `files.sh`, packages and locked Pi dependencies in `packages.sh`, privileged files and services in `system.sh`, session settings in `desktop.sh`.
- Add reviewed commands to both the `/bin/` allowlist in `.gitignore` and the installer. Never link entire `~/.pi`, `~/.local/bin`, or `~/.config/hypr` directories. Keep Omarchy's `hyprland.lua` and physical monitor settings local.
- Preview with `./setup --check`. Test with `./tests/setup.sh` and `shellcheck -x setup tests/setup.sh tests/stub`. `./setup` makes real desktop/system changes and restores private state; do not run it as a test on a live machine.
- Keep credentials, machine IDs, trust decisions, sessions, personal notes and generated caches out of Git. See `restic/README.md` and `bin/vulpix-private`. Never print secret values.
- Validate/reload affected components when applying live changes. Do not reset stock configs as part of setup.
