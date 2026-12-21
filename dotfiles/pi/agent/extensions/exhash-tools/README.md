# Portable upstream exhash for Pi

A standalone Pi extension using **the actual upstream Rust engine**, not a TypeScript reimplementation and not shell-command serialization.

## Install / move to another machine

Copy this entire directory to `~/.pi/agent/extensions/exhash-tools`, or copy your `.pi` directory as usual, then run `/reload`. No `npm install`, Python, uv, Rust, platform-specific executable, or first-run network download is required.

Runtime requirement: **Node 22+ with `node:wasi` enabled**. The extension probes Pi's executable and then `node` on `PATH`, selecting a verified Node runtime for the isolated worker. If Node is installed outside `PATH`, set `PI_EXHASH_NODE` to its executable before starting Pi. Bun-based/standalone Pi runtimes need an external Node install; if none is available, exhash reports this prerequisite clearly. The same committed WebAssembly artifact runs on Linux, macOS (Intel/Apple Silicon), and Windows.

`/exhash` displays the engine version/commit. Existing four-hex addresses from the previous extension are invalid: re-read files after reloading.

- Bundled upstream: `47dd5b49ad6ce77279062229e4138b2b905f906c`, declared version **0.4.19** (reviewed main commit after published/tagged 0.4.18).
- Source: <https://github.com/AnswerDotAI/exhash>.
- The ~1.4 MB `engine.wasm.gz` and `engine.json` travel with the extension.
- Runtime verifies the compressed artifact's SHA-256. Updates are explicit, not automatic.
- `pi-tool-display` is optional; the extension has its own fallback renderers and does not import sibling extensions or npm dependencies. When installed, all three tools use its single-line collapsed presentation; Ctrl+O restores full addressed output or edit diffs. Both extension load orders are supported.
- The old globally installed `exhash`/`lnhashview` commands are unused and untouched. Their displayed version is not the extension's version.

Portability validation: the backend suite has been run locally on Linux with Node 22, 24, and 26, including a relocated extension with an empty PATH. A GitHub Actions matrix tests the committed artifact on Linux/macOS/Windows. Local testing is **not** a claim that those remote jobs have already run. Windows symlink/Unix-mode tests are skipped; ordinary file, notebook, transfer, failure and relocation tests run on every OS.

## Model-facing interface

Three deliberately focused tools keep everyday calls short:

### `exhash_read`

```json
{"path":"src/example.ts","offset":1,"limit":100}
```

Returns `lineno|hash|content`, with a two-character Base64url hash. Copy addresses exactly.

- `pattern`: fancy-regex search returning edit-ready source lines, not unverified grep snippets. Use `(?i)` for case-insensitive search.
- `offset`: source-line cursor, including for continued searches.
- `cell`: notebook cell ID or unique prefix; use `exhash_open` first to discover IDs.
- Relative paths, absolute paths, `@` prefixes and `~` are supported.
- Output is capped at 2,000 lines/50 KiB. Very long rows retain their address and visibly clipped content. Full output is saved in a private temporary directory; continuation always makes progress.

### `exhash_edit`

The default `path` and optional `cell` keep single-file operations concise. Each command can override `path`/`cell`; use `cell: null` to explicitly select a raw file when the call has a default cell.

Operations: `substitute`, `delete`, `append`, `insert`, `change`, `join`, `move`, `copy`, `indent`, `dedent`, `sort`, `print`, `transliterate`.

**Addresses in examples are illustrative; use addresses from your own fresh read.**

```json
{
  "path":"src/example.ts",
  "commands":[
    {"address":"12|Py|","op":"substitute","pattern":"oldName","replacement":"newName","global":true},
    {"address":"12","op":"print"}
  ]
}
```

Core semantics:

- Literal `text` passes directly to upstream's structured API: dots and backslashes need no extra ex escaping; no dot terminator.
- `"x"` and `"x\n"` insert one line. `"x\n\n"` adds an empty line. `change` with `""` deletes the range; empty append/insert do nothing.
- Substitute uses fancy-regex: lookaround, pattern backreferences, literal multiline patterns/replacements, and optional `global`/`caseInsensitive`.
- Replacement groups are `$1`, `$0`, `${name}`; `${1}suffix` disambiguates. Use `$$` for a literal dollar. Prefer `change` for dollar-heavy literal text.
- No-match top-level substitutions and undefined captures fail before writing. Substitutions inside a `where` filter are lenient, as in upstream globals.
- Same-line in-place edits can reuse the line's **call-start** address within a batch. Ranges remain strict. Structural edits invalidate affected call-start records: order them bottom-to-top.
- `print` returns final addressed lines without changing the file. It also accepts bare line numbers/ranges.
- `0|AA|` inserts before line 1 and can create a missing file; parent directories must already exist. It is also a move/copy destination.
- `%` and `$` mutations require explicit `allowUnverified: true`; the default favors verified ranges.
- Only fields applicable to an operation are accepted; accidental/ignored fields fail loudly.

#### Filtered operations (`g` / `v`)

Use `where` on an addressed range, rather than nesting another command syntax. `invert: true` selects non-matching lines.

```json
{
  "path":"notes.txt",
  "commands":[
    {"address":"1|Py|,40|HD|","where":"TODO","op":"delete"}
  ],
  "dryRun":true
}
```

Filters do not wrap move/copy; select explicit source ranges for transfers. Nested filters are not exposed (the upstream structured API rejects nested globals).

#### Transfers without retyping

```json
{
  "path":"src/a.ts",
  "commands":[
    {"address":"12|Py|,20|HD|","op":"move","destinationPath":"src/b.ts","destination":"0|AA|"}
  ]
}
```

`destinationPath` defaults to the source file. `destinationCell` defaults to the source cell for same-file transfers, otherwise to raw-file text. Explicit fields avoid filename/colon/backslash ambiguity on Windows. Notebook cells may transfer to other cells or ordinary files; cells must already exist. A batch cannot mix raw notebook text with edits to its cells.

`dryRun: true` validates the complete batch and returns the hypothetical diff without writing. Its output hashes describe hypothetical output; they are **not** fresh addresses for the unchanged on-disk file.

`transliterate` takes `sourceChars` and `targetChars` with equal Unicode character counts. `indent`/`dedent` take `levels` (default 1), and call-level `shiftWidth` defaults to 4.

### `exhash_open`

```json
{"path":"src/example.ts"}
```

- Default: code/Markdown outline with verified section tokens; notebooks show a cell index.
- `tokens: ["copied-token", ...]`: view sections as hash-addressed source. Both boundary hashes must still match.
- `pattern`: search document source with fancy-regex and source-line continuation.
- `links: true`: list Markdown inline links and resolved destinations; follow by passing the returned path/URL to another call.
- `depth`: outline nesting depth.
- `cell`, optional `language`: navigate a notebook cell's headings/definitions.
- Code scanners: Python, JS, TS/TSX, Rust, Zig, Swift, using upstream tree-sitter grammars.
- Explicit HTTP(S) URLs are read-only documents, fetched only on request with a size/time limit. Local editing tools never fetch URLs.

The `start,end` address pair after a section token's `.|` is directly usable as an edit range. Navigation is a stateless adaptation of upstream's scanners, not a reproduction of every Python `Section` object/IPython magic. A fresh call re-reads the source.

## Safety and commit model

1. Validate structured commands and enumerate all source/destination paths.
2. Resolve symlinks; acquire Pi mutation queues in deterministic order for every physical file.
3. Snapshot UTF-8 bytes, reject NUL/non-UTF8/non-regular files, run upstream entirely in memory.
4. Prepare bounded output and any complete report artifact **before** writing.
5. Stage complete files beside their destinations, retaining original copies for rollback.
6. Recheck snapshot bytes, file identity/mode, and symlink targets; atomically rename each staged file.

A stale address, invalid command, engine timeout/crash, or cancellation before commit writes nothing. Once commit begins, cancellation does not interrupt it: it finishes or attempts rollback. A multi-file I/O failure rolls back earlier replacements only if they still contain our bytes. If an external writer interferes, retain recovery copies and report **partial commit; do not retry blindly**.

Honest boundaries:

- A single rename is atomic; a multi-file batch is **not crash-atomic**. It has staged writes and best-effort rollback, not a filesystem transaction.
- Snapshot rechecks narrow external-write races; there is no portable atomic compare-and-swap against other processes. Pi's queues coordinate only tools in the same Pi process.
- Upstream's short hashes are not cryptographic. A range verifies its endpoints, not every interior line; freshness is also model workflow guidance, not a stored read-permission registry.
- Ordinary files retain a UTF-8 BOM, uniform CRLF vs LF, and original final-newline presence. New/empty files use LF with a final newline. Mixed line endings normalize to LF on edits. No-op/print-only calls retain all original bytes and inode.
- Notebook writes use upstream's Rust JSON serializer, preserving numeric precision, metadata/outputs, source string/list representation and source final-newline presence; JSON formatting is normalized.
- Existing Unix owner/group/mode are preserved or staging fails before commit. New files use private permissions. Atomic replacement does not preserve hard-link identity, ACLs, xattrs or every platform's file attributes.
- Limits: 16 MiB per file, 32 MiB aggregate input, 500 commands, 512 MiB WASM linear memory, 30 seconds per engine computation. Reports do not become errors merely because display limits are exceeded.
- Full report artifacts are private temporary files, retained for follow-up reads. They can contain source code; remove them when no longer needed or let your temp-file policy clean them.

The worker receives no WASI preopened directories or environment, so upstream computes on supplied buffers and cannot directly commit files. It runs in a separate killable Node process. Node WASI is **not advertised as a hostile-code security sandbox**. Trust/review extension and build inputs as executable code.

Multi-section views use two short-lived workers regardless of section count: one outline verification, then one batch of up to 20 reads from the same source snapshot. The batch verifies/decompresses/compiles WASM once, using fresh WASI state per page. The whole batch shares the 30-second deadline, cancellation, and 128 MiB response cap. No persistent process or cross-call source cache is introduced; ordinary independent tool calls still start isolated workers.

Node 22 note: the worker disables V8's `turbo-fast-api-calls` optimization on that major version. A large-report test reproduced a WASI `fd_write`/GC native SIGSEGV without it. Node 24/26 use their defaults. In either case the worker cannot modify source files.

## Architecture / maintenance

- `index.ts`: Pi schemas, concise model guidance, tool rendering and optional display integration.
- `backend.mjs`: paths, validation, process management, output, file queues/commits, navigation presentation.
- `runner.mjs`: checksum verification and isolated WASI invocation, sharing one compiled module across a section-read batch; no package installation.
- `engine/src/main.rs`: small JSON adapter to unmodified upstream structured Rust commands, multi-buffer engine, hashes, diff reporting, scanners and notebook serializer.
- `engine/Cargo.toml` + `Cargo.lock`: exact upstream revision and locked dependency graph.
- `engine.wasm.gz` + `engine.json`: portable runtime artifact and build provenance.
- `THIRD-PARTY-NOTICES.txt`, `licenses/`: redistribution notices.

The adapter handles transport/presentation and ordinary-file newline policy. It does not duplicate upstream's hashing, regex, command execution, call-start verification or parser algorithms. Upgrades remain reviewable Cargo revision changes plus a rebuilt artifact.

### Rebuild / upgrade (maintainers only)

Install rustup and wasi-sdk **34.0**. The checked-in `rust-toolchain.toml` selects Rust **1.99.0** and `wasm32-wasip1`.

```sh
# From this directory; use your platform's wasi-sdk distribution.
export WASI_SDK_PATH=/path/to/wasi-sdk-34.0
npm run build:engine
npm test
```

PowerShell uses `$env:WASI_SDK_PATH = 'C:\path\to\wasi-sdk-34.0'`. None of these compiler dependencies are needed on machines that only run the extension.

To adopt a new upstream commit, review it, change `rev` in `engine/Cargo.toml`, deliberately update `Cargo.lock` with Cargo, rebuild, and run tests. Commit the source changes, lockfile, notices, `engine.json` and `engine.wasm.gz` together. Never replace the artifact alone or let runtime track upstream main. The build uses `--locked`; the manifest records upstream SHA, Rust/WASI versions, artifact checksum and lockfile checksum.

Tests require no npm dependencies:

```sh
npm test
# Additionally exercise actual Pi registration/schemas/rendering when its package is available:
PI_PACKAGE_DIR=/path/to/node_modules/@earendil-works/pi-coding-agent npm test
```

The host integration test otherwise skips. Cross-platform CI runs the backend/commit tests without installing Python, uv, Rust, or exhash.
