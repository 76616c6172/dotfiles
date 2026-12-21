# Local install notes

Manual snapshot copied from `git@github.com:MasuRii/pi-tool-display.git`.

Audited commit: `7d049f13b91a1c6b1892f6d746a49164218e0f23`.

Local patch:
- `src/index.ts` disables `registerThinkingLabeling(pi)` because that feature registers a `context` hook and mutates outbound model context to strip display-only thinking labels.
- `src/tool-overrides.ts` omits MCP wrapper registration because it can mutate agent-visible prompt metadata.

Local collapsed-tool policy:
- `src/single-line-tools.ts` uses Pi's supported `renderCall`, `renderResult`, shared renderer state, and `renderShell: "self"` APIs. Each collapsed text tool is one width-clipped summary row, including pending calls and failures. The existing grouped-tool spacing keeps adjacent calls compact.
- Native `toolPendingBg`, `toolSuccessBg` and `toolErrorBg` backgrounds paint the full width in both collapsed and expanded views, using Pi's `Box` without vertical padding. Tool labels stay first (`edit`, `$`, etc.); no added status prefix or output snippet. Failed commands do not show the success-oriented `output hidden` hint. Full errors, output and diffs remain available with Ctrl+O; collapsed results do not build hidden diff previews.
- This changes presentation only: no tool arguments, schemas, execution, model-facing results or session content are rewritten.
- All seven built-in coding-tool renderers are registered synchronously through `pi.registerToolRenderer`. No built-in tools are reconstructed or registered: Pi owns execution, argument preparation, execution context, schemas (including `outputSchema`), constrained sampling, and prompt metadata. This requires Pi's current renderer API; older hosts fail clearly instead of falling back to execution wrappers.
- `/reload` rebuilds historical tool rows before lifecycle hooks, so renderer registration cannot be deferred. Disable `registerToolOverrides.<name>` if another extension should own that renderer; unselected tools delegate through `next()`.
- Overwrite previews capture previous content in a read-only `tool_call` hook, only in TUI mode. Preview errors never block native execution; the bounded cache and per-row retention keep existing diffs available without modifying results.
- The three exhash tools opt into the same policy through the optional display API, in either extension load order. Standalone exhash rendering still works without this extension.
- Expanded read/search output is available even with `hidden` configured. The old collapsed preview-line settings no longer expand these collapsed text rows.
- Tool image previews follow expansion too: collapsed rows contain no image or image spacer; expanded rows show images only if Pi's image setting is enabled. User-message attachments and model-facing image data are untouched.
- Pi appends tool images outside extension renderers, so `src/collapsed-tool-images.ts` adds a small, guarded, process-local compatibility patch to the tool view's `updateDisplay` method. It temporarily gates the view's `showImages` flag while building collapsed components and restores the preference in `finally`. It never changes tool results. Revalidate these internal members when upgrading Pi.
- MCP wrapping remains disabled, and X search is disabled in this environment; these are not globally intercepted.

Local verification:
- `npm test --prefix pi-tool-display` uses the installed Pi npm host (override with `PI_PACKAGE_DIR`). It exercises actual tool-execution components before any lifecycle hooks, at narrow widths, during streaming/errors, across Ctrl+O transitions, in both exhash load orders, and with retained overwrite diffs.
- For a compiled Pi install, also set `PI_TEST_BINARY=/absolute/path/to/pi`. This runs an isolated, offline smoke test inside that binary using its actual embedded TUI and extension APIs. The npm host may differ from the interactive binary; both must be checked.
- Registration tests reject built-in `registerTool` calls, verify untouched native fields and resolver fall-through, and check native Bash provider/model environment plus output-schema metadata inside compiled Pi.
- Image tests cover Kitty and iTerm2 graphics: collapsed/expanded transitions, repeated redraws, the global image setting, unchanged attachment data and reload idempotence.
- This copied upstream snapshot lacks its original `tsconfig.json`; its upstream build/typecheck scripts are not usable as-is.

This directory intentionally has no `.git` metadata and will not track upstream automatically.
