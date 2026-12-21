# Private state (`vp`)

`bin/vulpix-private` is a Python 3.11+ standard-library CLI. `vp` is its Zsh alias. Run the file directly before the first login. Git contains [default paths](backup-paths.txt), not your private backup policy, files or credentials.

## Bootstrap secrets

Export these in the terminal running `./setup` or the CLI. Use a password manager or a private, owner-only file **outside the checkout**. Do not paste secrets into command arguments, shell history, a Git file, or a test report.

- `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`
- `R2_ACCESS_KEY`, `R2_SECRET_ACCESS_KEY` (or the AWS access-key ID and secret variables)
- Exactly one of `RESTIC_PASSWORD` or `RESTIC_PASSWORD_FILE` (a readable file containing the repository password)

The default repository is `s3:https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com/$R2_BUCKET_NAME/dotvulpix-restic`. Check for unrelated `AWS_*` or `RESTIC_REPOSITORY` overrides before using it. Keep a separate recovery copy of these credentials: a backup of `~/.secrets` cannot unlock itself.

## Existing machine

```bash
bin/vulpix-private check-env    # local validation only
bin/vulpix-private list         # review the effective backup paths
bin/vulpix-private doctor       # also checks bucket reachability
bin/vulpix-private backup       # real upload, tagged dotvulpix-private
```

Only for an **empty new repository**, `bin/vulpix-private init` checks or creates the bucket (`ensure-bucket`) and initializes Restic. Bucket creation requires more permissions than a normal backup. Neither setup nor restore initializes a repository.

`vp add ~/.config/some-app/private-file` creates or updates `~/.config/vulpix/backup-paths.txt`, **not Git**. The first add starts from the public defaults. Once present, the local list replaces those defaults. Use literal `~/...` paths, not symlinks, glob patterns or directories containing the checkout. Missing paths produce warnings. Documents and other personal data directories are opt-in. Put any Restic exclusion patterns in `~/.config/vulpix/exclude.txt` (one per line). A backup automatically includes these two files when present; don't add them to the path list. Run `vp backup` to upload changes.

## Migration from the old layout

- If you used checkout-local rules, copy the reviewed `restic/backup-paths.txt` and `restic/exclude.txt` from the **old private checkout** to `~/.config/vulpix/` on the source machine with mode `0600`. Don't overwrite any existing policy. Check the list before backing up. For snapshots without policy files, supply the policy separately on the destination before restoring, or only the public defaults will be selected.
- Take a new backup on the authoritative machine **before** installing a second machine. Check that `~/.gitconfig.local` contains the desired identity. The new installer seeds it from existing Git identity keys if missing. To prepare it without applying setup, see the root README.
- `~/.config/omarchy/shell.json` is now included, not its stale copy in the repo. It can contain personal widget settings. Setup allows a byte-identical stock shell file to be replaced, but keeps customized files.
- `~/.pi/agent/auth.json` is the portable name. Backup permits reading that one ignored file on an old `~/.pi` link; restore also recognizes the old `.../dotvulpix/dotfiles/pi/agent/auth.json` snapshot root. Setup never restores into the checkout. Existing whole-directory links are not silently relocated; keep your local checkout until you have migrated any private data.
- The old checkout `bin/` is deliberately **not restored or backed up**. Review any private scripts there and move them to a dedicated private path before adding that path. Older snapshots are not deleted.

## Restore

`./setup` installs Restic and invokes `bin/vulpix-private restore`. It selects the latest tagged snapshot across machines. If the snapshot contains explicit backup policy files, they are restored first without replacing any local policy. The helper then matches the effective path list against the same snapshot's explicit backup roots, not arbitrary nested names. It stages under the destination home, then copies missing files without following existing symlinks into other trees. Allow space for both staging and restored data. Inspect warnings: optional paths can be absent. Avoid backing up a partially restored machine; the latest tag is shared.

`vp restore` by itself never replaces existing files. `vp restore --overwrite` is an explicit, potentially destructive recovery action for **all** listed paths, not a normal update. Preserve local changes first. To check restore behavior without real credentials or network access, run `./tests/setup.sh` with Restic installed.
