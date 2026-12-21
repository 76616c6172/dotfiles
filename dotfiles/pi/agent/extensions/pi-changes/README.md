# Pi Changes

A quiet, read-only **session changes drawer**, floating at the top in fullscreen
mode. Uses Pi's supported overlay, widget, component, mouse and focus APIs. No
layout patches, replacement editor/footer, hover timers, or external window.

## Use

Run `/reload` after installation. The baseline starts when the extension first loads
for that session; it cannot retrospectively reconstruct changes made before installation.

The drawer **opens automatically on every new or modified diff**, even after manual
collapse, without moving keyboard focus away from your editor. Identical refreshes,
status-only staging changes and disappearing diffs do not reopen it.

The top-right controls stay together in both states: **`(tab to open) [auto open on]`**
when collapsed, **`(tab to close) [auto open on]`** when expanded. Both use Pi's native
plain `dim` foreground, exactly like its bottom-right model name, without the drawer
palette's contrast boost or bold. Click **`[auto open on]`** to turn it off (showing
**`[auto open off]`**) in either state; this never opens/closes the drawer or takes focus.
Click the Tab hint to open/close. On narrow layouts both controls hide together rather
than crowding the summary. Press **a** while the drawer is focused to toggle auto-open
at any width (also available in regular mode). The preference lasts for this mounted
drawer; reload, a new session or hide/reopen restores the default **on**.
When collapsed in a narrow terminal it shows:

```text
╭──────────────────────────╮
│▸ 3 files changed  +24 −7 │
╰──────────────────────────╯
```

Press **Tab** to expand and immediately focus the visible drawer, or collapse it back to the editor.
Active completion menus and dialogs keep their native Tab behavior; Shift+Tab is unchanged.
Click the summary bar outside the auto-open toggle, run **`/diff`**, or press
**Ctrl+Alt+D** to toggle it too. Clicking the top border, bottom bar or bottom border
also collapses the expanded drawer. The collapsed frame reopens it except for the
auto-open toggle, which only changes that preference.
Expanded side borders are decorative; file rows and the diff preview retain their
own controls.
In fullscreen mode it floats at the **top of the window**, with a **fixed height of
50% of the terminal**. Switching files or hunks and receiving updated diffs never
change that height. Larger hunks remain scrollable; limited-preview notices fit
inside the same budget. Terminal resizing adjusts the 50% height. The drawer never
moves the prompt or resizes the fullscreen transcript viewport.

Sizing always leaves the **entire current input dock** (wrapped/multiline prompt,
completion menu, following widgets and footer) plus two rows of breathing room.
At least eight terminal rows remain outside the panel on normal-sized terminals;
that minimum scales down in tiny terminals. If the dock grows, the panel can shrink
below 50%, or disappear temporarily when even a summary would overlap the prompt.
An invisible panel returns keyboard focus to the editor. Hunks beyond the safe
ceiling remain scrollable; manual wheel scrolling never snaps back to the hunk start.

Sizing measures only components following our mounted widget via public `Container`
children and `render(width)`, never the transcript or private layout state. Both Pi
display modes use this budget; unknown/unmounted layouts use the same 50% ceiling.
Wide terminals get a file list beside a unified diff, using 40% of the inner width
up to 56 columns; terminals below 90 columns show one file at a time. Tiny terminals retain only the summary. Colors follow the active Pi theme,
including live theme switches. Header, body, footer, errors and collapsed summaries
use **the same terminal-default background as the rest of Pi**, with no added
warmth, lightness adjustment, or compaction tint. The base renders as the native
default rather than an RGB guess or a 256-color approximation. Derived colors use
Pi's reported terminal background (or its light/dark fallback when unavailable).
Text contrast rules, selection styling and relative diff-highlight strengths remain
unchanged, calculated from this unmodified base. Terminal reports, theme changes
and color-mode changes refresh the derived palette. No fixed RGB palette is applied.
Both expanded and collapsed drawers have a complete rounded `╭─╮ / │ │ / ╰─╯`
frame in the theme's `borderMuted` color on the same Pi background. Borders fit
within the adaptive height budget, and pointer targets account for their inset. Collapsed
views frame a single summary row; tiny terminals omit the frame when it cannot fit.
Selection is derived from Pi's background, with a 0.045 lightness shift and a
small contribution from the theme's `selectedBg` hue. Pi handles truecolor / 256-color conversion.

A drawer-local palette retains theme foreground hues and full text chroma
(85% for borders), adjusting lightness against the body, selection and both
row/word diff backgrounds. Text targets 6.5–12:1 contrast; hints target 5–6:1;
decorative borders target 2:1 on the body. Contrast is measured after RGB gamut mapping and 256-color
quantization. Unusual surfaces where the target is impossible use the best black
or white endpoint. Bright text becomes gentler; unreadably dim text is lifted,
not faded further. Pi's syntax output is recolored locally with the same rules,
preserving source text and attributes except faint, which would undo the contrast
floor. Global Pi colors are never changed. Palettes are cached per active theme,
terminal background and color mode.

The file list is a compact, fully expanded tree of **changed files only**. Muted
directory headings appear once; single-child directory chains compress into labels
like `src/components/`. Directories sort before files, with natural ordering among
siblings. Filenames align within each directory. Addition and deletion counts use
separate right-aligned columns, sized across all files so scrolling never shifts them.
Limited-preview markers have their own space rather than displacing the counts.
Worktree and `[index]` versions stay adjacent; the summary counts each path once,
never directories. Keyboard navigation skips directory rows, and clicking a directory
or blank row does nothing. Wheel scrolling includes both directory and file rows.

Only filenames that exceed their available space are shortened in the middle,
preserving the start and extension where possible. Very deep indentation is capped
to leave room for names. Narrow terminals retain the single-file view, and the
preview header retains the full path (clipped to the available preview width).
The preview title starts with a compact position label, e.g.
`Hunk 2/5 (n/N) · src/parser.ts · unstaged`. `n/N` cycles through the selected file's
available hunks, wrapping from last to first and first to last. The counter tracks
the selected hunk even when multiple hunks share a viewport; mouse scrolling
instead follows the hunk at the top of the preview. Non-text/metadata-only previews
omit the counter. Limited previews count only the available hunks.
The compact `(n/N)` hint follows the hunk counter. There is no normal footer row;
only limited-preview notices or refresh errors add a bottom message.

Diff previews use Pi's syntax highlighting, colored line numbers and `▌` change
bars, inspired by `pi-tool-display` without depending on that extension. Adjacent
removed/added lines are paired in order for word-level emphasis. Changed rows use
OKLCH-derived backgrounds, including gutters and padding: retain the theme's diff
hues, anchor lightness to Pi's background, and cap chroma for balanced intensity.
Rows shift perceptual lightness by 0.02 and words by 0.045 (lighter in dark themes,
darker in light themes), with chroma capped at 0.015 / 0.035 respectively. Muted
accents stay muted; Pi handles gamut mapping and terminal color conversion. This
avoids muddy hue mixing on colored backgrounds. Tint calculations use Pi's already
reported terminal background (or Pi's light/dark fallback when unavailable); no
extra terminal queries are made. Unchanged areas use the terminal-default background.
Context uses a quiet `│` gutter. The unified layout stays one row per source line;
horizontal scrolling is unchanged.

Highlighting is lazy and cached for the selected file, and resets on content or
theme changes. Word comparisons are bounded to 700-character lines and a short
computation budget; syntax highlighting skips lines over 4,000 characters. Unknown
languages and highlighting failures fall back to readable plain text. Terminal
control characters are sanitized before highlighting.

### Since your latest message

The drawer keeps the full session diff. **Bullet-colored, bold filenames** identify
files whose current contents differ from the checkpoint at your latest user message.
The hue comes from Pi's `mdListBullet` token (gold in `nox-oscura`), not its quieter
general-purpose `accent`; saturation and contrast follow the drawer palette.
Recently changed lines use it on gutter bars. There is **no extra word/character recency tint**.

Ordinary red/green row backgrounds, semantic word emphasis, and syntax colors remain
unchanged. Older edits, hunk headers, unchanged context, and padding keep their usual styling.
The summary's `N since your message` counts distinct files, not hunks or edit calls.

- Reset when a user message actually enters the conversation, including delivered
  steering/follow-up messages—not on each assistant/tool turn or slash command.
- Compare actual file contents, including shell/external edits. Staging old contents
  alone and line-number shifts do not count as new edits. This is **net change**, not
  an audit of every touch: fully reverted/committed session changes still disappear.
- Compare **session base → message checkpoint → now** to identify recently changed
  lines, without marking older edits elsewhere in the same hunk. Character-level
  alignment still distinguishes old and new edits, but does not color code characters.
  Removed text is marked only where it survived until the checkpoint. A deletion of
  prompt-only text gets a gutter marker at its location instead of inventing old text.
- Newline-only edits and costly character comparisons retain gutter cues; binary or
  unavailable comparisons keep just the file cue. No whole-hunk highlighting.
- Reload/resume preserve the checkpoint for the same latest user message. A different
  conversation branch clears the cue because navigating history doesn't restore files.
  On first installation, a missing checkpoint, or a failed capture, highlighting starts
  with the next successfully captured user message; it cannot reconstruct the past.
- Capture shares one fresh, serialized Git refresh at the message boundary. Existing
  polls reuse immutable annotations without reserializing every span. The three-way
  comparison aligns lines first, then refines changed blocks of at most 8,000 characters
  with a character diff, under a shared 30 ms budget and bounded edit lengths. Work
  only runs on content/baseline changes; the renderer uses the resulting row markers
  without applying character tints. No new polling, tool interception, or per-render Git/diff work.
  Both baselines remain private and outside model context.

| Action | Control |
|---|---|
| Open / collapse | Tab; click `(tab to open/close)` or summary outside auto-open; click bottom border; `/diff`, Ctrl+Alt+D |
| Auto-open on new edits | Click top-right `[auto open on/off]` in either state; a while focused |
| Select file | Click row; Up or k previous; Down or j next |
| Select / copy diff text | Drag in preview; double-click word; triple-click visible row; Pi's copy controls |
| Scroll diff | Mouse wheel / touchpad over preview |
| Scroll file list | Wheel over file list |
| Next / previous hunk | n / N (Shift+n), wrapping in both directions |
| Horizontal scroll | ] / [ |
| Return to editor without collapsing | Escape; typing an unbound key |
| Force refresh / retry | `/diff refresh` |
| Hide indicator for this runtime | `/diff hide` (reopen with `/diff`) |

Automatic appearance and refresh **never steal keyboard focus**. Tab opens and focuses
the drawer, and closes it back to the editor. Clicking the open drawer also focuses it.
Unbound keys (including q, h and l) return to the previous editor and pass
through **without collapsing**; documented navigation keys remain reserved while focused.
Escape returns focus without collapsing; in the editor it still interrupts the agent.
Typing, pasting and submitting leave the drawer open. File selection and reading
position are retained across refreshes where possible.

Preview text uses Pi's native fullscreen selection, highlighting and clipboard path,
including its copy-on-select setting. Dragging does not take keyboard focus; a single
click still focuses the drawer. File rows, navigation titles in narrow mode, and frame
controls keep their existing click behavior. Selection follows visible screen rows,
not source-code-only ranges: multi-line copies can include gutters, borders and the
file list. It does not auto-scroll the diff. Regular mode keeps terminal-owned selection.

Mouse interaction requires fullscreen mode. Regular mode retains the above-editor
widget, commands and keyboard controls. Placement is chosen when mounted.
Page Up/Down, Home/End, prompt jumps and configured viewport shortcuts remain Pi's
native transcript controls, **even while the drawer has keyboard focus**. Wheel
outside the panel scrolls the transcript; inside it scrolls the list or diff.

The fullscreen presentation is a non-capturing, top-anchored `showOverlay()` owned
by a zero-height `setWidget()` component. The mounted owner takes keyboard focus
for drawer keys, leaving native viewport routing intact. No renderer replacement,
private layout access, or transcript modifications. A mounted input listener handles
only Tab for a visible drawer, from the prompt or drawer itself; completion menus,
selectors, other overlays and Shift+Tab retain native behavior. Hide/reload/shutdown
remove the listener. The guarded `isOverlayFocused()` compatibility probe protects
editor-like dialogs; revalidate it when upgrading Pi.

**Overlay trade-offs:** the panel covers transcript rows rather than reserving
space. Collapse it to the framed summary or use `/diff hide` to reveal everything. Pi currently
disables scrollbar dragging and limits mouse text selection to the visible screen
while any overlay exists. Use `/diff hide` before switching `/tui` modes, then
`/diff` to reopen in the new mode. Hide, reload and shutdown remove only this
extension's overlay.

This version intentionally uses **click**, not hover. Pi currently delivers hover
inside a component without a reliable pointer-leave event. There is no fake timeout
that closes the drawer while you read.

## What “session changes” means

- Track the whole current Git working tree, including staged, unstaged and untracked
  files, but not ignored untracked files. Works when Pi starts in a subdirectory or
  a linked worktree.
- Exclude content changes already present when tracking first started for this session.
  Further edits to an already-dirty file are compared against its startup contents.
- Include later changes regardless of author: Pi, your editor, or a shell command.
- Only show changes still uncommitted. Committed/reverted changes disappear. After a
  commit or HEAD switch, carry pre-session dirty text onto the new HEAD using a
  three-way merge of private temporary copies. On conflicting/non-text baseline
  changes, the newly committed version wins; this is not a full historical audit.
- A distinct staged version is shown as an extra `[index]` row when needed (e.g. you
  stage an edit and then revert the worktree). Header totals count each file once,
  preferring its worktree version, otherwise its staged version. Staging existing
  content alone is not a new session edit.
- Renames are represented as delete/add pairs, rather than guessed attribution.
- Binary files, submodules, permission-only changes and empty files have explicit
  summaries. Submodule contents are not recursively inspected.

Refresh is debounced after tool completion and agent completion, with an ignore-aware
Git status check every two seconds for external/shell edits. Git runs asynchronously,
without a shell, external diff drivers, textconv, or optional index locks. Polling
avoids recursive watchers over generated trees and symlinked dotfiles.

### Private baseline storage

`${XDG_CACHE_HOME:-~/.cache}/pi-changes/` stores a baseline per repository and Pi
session ID. Directory permissions are `0700`, files `0600`. These files can contain
**copies of pre-existing dirty source text and dirty contents at your latest message**,
so treat the cache as private. Prompt text and image data are not stored here.
Nothing is stored in this repository, Git objects/index/refs, or Pi's session log.

Reload and resume reuse the baseline. A new/forked session gets a fresh baseline.
Navigating the conversation tree does not rewind the filesystem or the baseline.
If a resumed session has no cache, tracking begins at resume—not its historic start.
Deleting a session's cache resets that baseline on next load. Cache files are retained
until you remove them; do not publish or back them up as public dotfiles.

Safety limits: 500 changed paths, 256 KiB text per file, 8 MiB of startup dirty text,
up to 4 MiB of serialized message-checkpoint contents (also bounded by remaining cache
space), 4,000 preview rows, bounded diff computation and Git command timeouts. A `*` means
some previews/counts are limited; unavailable binary/large-file counts are not
invented. Excessive change sets pause tracking visibly rather than show partial
results as complete. Errors retain the last snapshot, marked paused. Use `/diff
refresh` to retry after fixing an initialization error.

## Context isolation

The extension registers a user command, a shortcut, scoped terminal Tab routing, and
notification-only lifecycle handlers. No agent tools, context hooks, message injection, tool-result
changes, editor prompt insertion, or model calls. Non-interactive/RPC modes start
no tracker or UI. The existing `/diff-review` extension is untouched.

## Install and develop

This directory is auto-discovered through its `index.ts` under
`~/.pi/agent/extensions/`. The dotvulpix installer links this extension, not
Pi's private state directory.

```sh
cd ~/.pi/agent/extensions/pi-changes
npm ci --ignore-scripts --legacy-peer-deps
# Then /reload in Pi.
```

Pi supplies its own `@earendil-works/*` modules at runtime; don't install a separate
runtime copy. For local typechecking and tests, link the installed **npm** host's
packages into the ignored development node_modules:

```sh
npm run link-host
npm run check
```

`link-host` discovers the global npm Pi installation. Alternatively set
`PI_CHANGES_HOST_ROOT` to that installation's `@earendil-works/pi-coding-agent`
directory. This is development-only and does not change Pi's installed files.
A compiled Pi distribution supplies runtime modules but not the TypeScript declarations.

Tests cover Git baseline/reload/commit behavior, staging, worktrees, symlinks,
unsafe terminal text, focus, real fullscreen overlay mouse dispatch, top anchoring,
resize, native transcript scrolling/search, narrow sizes, live colors, regular-mode
fallback, stacked-overlay cleanup, and UI-only API usage.

Tests also cover prompt resets, queued refreshes, shifted/deleted hunks, staging,
commits, reload persistence, branch changes, and gutter-only recency in dark/light/256-color
modes. To run the isolated compiled-runtime check too:

```sh
PI_TEST_BINARY=/absolute/path/to/pi npm run check
```

The optional test runs the real Git tracker and drawer renderer inside that binary,
using its embedded TUI/theme APIs. No model requests are needed.
