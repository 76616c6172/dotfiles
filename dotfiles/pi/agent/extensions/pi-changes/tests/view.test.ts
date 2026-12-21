import assert from "node:assert/strict";
import { test } from "node:test";
import { stripVTControlCharacters } from "node:util";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { backgroundAnsi, rgbColor, Container, ScrollView, TuiAltScreen, TuiMainScreen, VStack, visibleWidth, type Terminal } from "@earendil-works/pi-tui";
import { makeChange, type Change } from "../git.ts";
import { ChangesDrawer, compactFilePath, safeText } from "../view.ts";
import { ChangesOverlay } from "../overlay.ts";
import { bodyBackgroundAnsi } from "../background.ts";
import { drawerPalette } from "../palette.ts";

class MemoryTerminal implements Terminal {
  columns = 130; rows = 40; kittyProtocolActive = false;
  input: (data: string) => void = () => {};
  resize: () => void = () => {};
  writes: string[] = [];
  start(onInput: (data: string) => void, onResize: () => void) { this.input = onInput; this.resize = onResize; }
  stop() {} async drainInput() {} write(data: string) { this.writes.push(data); }
  moveBy() {} hideCursor() {} showCursor() {} clearLine() {}
  clearFromCursor() {} clearScreen() {} setTitle() {} setProgress() {}
}
const theme = (code = 32, mode: "truecolor" | "256color" = "truecolor") => {
  const customMessageBg = code === 32 ? rgbColor(26, 27, 32) : rgbColor(240, 238, 235);
  const getBgAnsi = (color: string) => color === "customMessageBg"
    ? backgroundAnsi(customMessageBg, mode) : "\x1b[48;5;236m";
  return {
    fg: (color: string, value: string) => `\x1b[${color === "mdListBullet" ? "38;2;230;231;163" : code}m${value}\x1b[39m`,
    bg: (color: string, value: string) => `${getBgAnsi(color)}${value}\x1b[49m`,
    bold: (value: string) => `\x1b[1m${value}\x1b[22m`,
    colors: { customMessageBg, toolDiffAdded: rgbColor(80, 190, 130), toolDiffRemoved: rgbColor(220, 90, 100),
      warning: rgbColor(230, 190, 100),
      selectedBg: rgbColor(35, 37, 43), dim: rgbColor(92, 105, 116), borderMuted: rgbColor(70, 71, 79),
      toolDiffContext: rgbColor(200, 200, 200),
      mdListBullet: rgbColor(230, 231, 163), accent: rgbColor(150, 140, 230), text: rgbColor(200, 200, 200), muted: rgbColor(120, 120, 120), thinkingXhigh: rgbColor(200, 200, 200) },
    getBgAnsi,
    getColorMode: () => mode,
    appearance: code === 32 ? "dark" : "light",
  } as unknown as Theme;
};
const change = (path = "src/parser.ts", n = 40): Change => makeChange(path, "work", "unstaged",
  { kind: "text", key: "old", text: Array.from({ length: n }, (_, i) => `old line ${i}`).join("\n") + "\n", mode: "100644" },
  { kind: "text", key: `new-${path}-${n}`, text: Array.from({ length: n }, (_, i) => `new line ${i}`).join("\n") + "\n", mode: "100644" });

function hunkedChange(path = "src/parser.ts", starts = [0, 12, 24], rows = 60): Change {
  const item = change(path, 1);
  item.fingerprint = JSON.stringify([path, starts, rows]);
  item.hunks = starts;
  item.rows = Array.from({ length: rows }, (_, i) => ({ kind: "context", text: `context ${i}` }));
  for (const [i, row] of starts.entries()) item.rows[row] = { kind: "hunk", text: `@@ hunk ${i + 1} @@` };
  return item;
}

function setup(mode: "fullscreen" | "regular" = "fullscreen") {
  const terminal = new MemoryTerminal();
  const tui = mode === "fullscreen" ? new TuiAltScreen(terminal) : new TuiMainScreen(terminal);
  const typed: string[] = [];
  const editor = { focused: false, render: (_width: number) => ["> original prompt"], invalidate() {},
    getText: () => typed.join(""), isShowingAutocomplete: () => false,
    handleInput: (data: string) => { typed.push(data); } };
  let activeTheme = theme();
  const drawer = new ChangesDrawer(tui, () => activeTheme);
  const document = new Container();
  document.addChild({ render: () => Array.from({ length: 70 }, (_, i) => `Conversation ${i}`), invalidate() {} });
  const owner = mode === "fullscreen" ? new ChangesOverlay(tui, drawer) : drawer;
  const widgets = new Container(); widgets.addChild(owner);
  const footer = new Container();
  tui.addChild(document); tui.addChild(widgets); tui.addChild(editor); tui.addChild(footer);
  if (tui instanceof TuiAltScreen) tui.setLayoutRoot(new VStack([
    { component: new ScrollView(document, { follow: "end", primary: true }), basis: 0, grow: 1 },
    widgets, editor, footer,
  ]));
  tui.setFocus(editor);
  tui.start();
  const update = (changes: Change[]) => { drawer.update({ changes, started: "2026-01-01" }); tui.renderNow(); };
  return { terminal, tui, drawer, owner, editor, document, widgets, footer, typed, update,
    switchTheme: () => { activeTheme = theme(35); tui.invalidate(); } };
}

test("compact paths preserve basenames and nearest directories, shortening long filenames in the middle", () => {
  assert.deepEqual(compactFilePath("src/Button.tsx", 30), { directory: "src/", filename: "Button.tsx" });
  assert.deepEqual(compactFilePath("deep/src/components/Button.tsx", 23), { directory: "…/components/", filename: "Button.tsx" });
  assert.deepEqual(compactFilePath("deep/src/Button.tsx", 10), { directory: "", filename: "Button.tsx" });
  assert.deepEqual(compactFilePath("deep/VeryLongComponent.tsx", 12), { directory: "", filename: "VeryLo…t.tsx" });
  assert.deepEqual(compactFilePath(".gitignore", 20), { directory: "", filename: ".gitignore" });
  for (const path of ["deep/界👩‍💻é.ts", "src/VeryLongFilename.tsx", "src/.gitignore", "src/README", "bad\x1b[2J/unsafe.ts"]) {
    for (let width = 0; width <= 40; width++) {
      const result = compactFilePath(path, width);
      assert.ok(visibleWidth(result.directory + result.filename) <= width, `${path} at ${width}`);
      assert.ok(!(result.directory + result.filename).includes("\x1b"));
      const basename = safeText(path).split("/").at(-1)!;
      if (visibleWidth(basename) <= width) assert.equal(result.filename, basename);
    }
  }
});

test("file rows retain filenames, staged markers, counts and dim directory context", () => {
  const f = setup();
  try {
    const path = "deeply/nested/components/Button.tsx";
    const colors = theme();
    const drawer = new ChangesDrawer(f.tui, () => colors);
    drawer.update({ changes: [change(path, 1), { ...change(path, 1), id: `index:${path}` }], started: "" });
    for (const width of [90, 130, 200]) {
      const lines = drawer.render(width).map(stripVTControlCharacters);
      assert.match(lines[2]!.split("│")[1]!, /^  deeply\/nested\/components\//);
      for (const row of lines.slice(3, 5)) {
        const cell = row.split("│")[1]!;
        assert.match(cell, /Button\.tsx\s+\+1 −1/);
      }
      assert.match(lines[4]!, /\[index\]/);
      assert.match(lines[1]!, /1 file changed  \+1 −1/, "directories and index versions do not inflate totals");
      assert.ok(lines.every((line) => visibleWidth(line) <= width));
    }
    const row = drawer.render(130)[3]!;
    assert.ok(drawer.render(130)[2]!.includes(drawerPalette(colors).fg("dim", "  deeply/nested/components/")));
    assert.ok(row.includes(drawerPalette(colors).fg("text", "Button.tsx")));
    assert.ok(row.includes(drawerPalette(colors).fg("dim", "").split("\x1b[39m")[0]!));
    assert.ok(stripVTControlCharacters(drawer.render(200)[2]!).includes(path), "preview retains full path when it fits");
  } finally { f.tui.stop(); }
});

test("file list gets more room for long filenames while preserving the narrow layout", () => {
  const f = setup();
  try {
    f.update([change("src/VeryLongComponentFilename.tsx", 1)]);
    for (const [width, fileWidth] of [[90, 35], [130, 51], [200, 56]] as const) {
      const lines = f.drawer.render(width).map(stripVTControlCharacters);
      const cell = lines[3]!.split("│")[1]!;
      assert.equal(visibleWidth(cell), fileWidth + 1, "file column plus separator padding");
      if (width >= 130) assert.ok(cell.includes("VeryLongComponentFilename.tsx"));
      assert.ok(lines.every(line => visibleWidth(line) <= width));
    }
    assert.match(stripVTControlCharacters(f.drawer.render(89)[2]!), /‹ src\/VeryLongComponentFilename\.tsx ›/);
  } finally { f.tui.stop(); }
});

test("tree rows expose structure with aligned names and right-aligned counts", () => {
  const f = setup();
  try {
    f.update([change("package.json", 1), change("src/App.tsx", 2), change("src/components/Dialog.tsx", 10),
      change("src/components/Button.tsx", 1), change("tests/unit/session.test.ts", 1)]);
    const lines = f.drawer.render(130).map(stripVTControlCharacters);
    const cells = lines.slice(2, 10).map(line => line.split("│")[1]!.trimEnd());
    assert.deepEqual(cells.map(cell => cell.replace(/\s+\+\d+\s+−\d+$/, "")), [
      "  src/", "    components/", "›     Button.tsx", "      Dialog.tsx", "    App.tsx",
      "  tests/unit/", "    session.test.ts", "  package.json",
    ]);
    assert.match(lines[1]!, /5 files changed/);
    assert.equal(cells[2]!.indexOf("Button"), cells[3]!.indexOf("Dialog"));
    assert.equal(visibleWidth(cells[2]!), visibleWidth(cells[3]!), "stats end at the same column");
  } finally { f.owner.dispose(); f.tui.stop(); }
});

for (const mode of ["fullscreen", "regular"] as const)
test(`tree navigation skips directories and survives regrouping in ${mode} mode`, () => {
  const f = setup(mode);
  try {
    const files = [change("z.ts"), change("src/Button.tsx"), change("src/other/Dialog.tsx")];
    f.update(files); f.drawer.open(); f.tui.renderNow();
    assert.equal(f.drawer.selection?.path, "src/other/Dialog.tsx");
    f.terminal.input("j"); f.tui.renderNow();
    assert.equal(f.drawer.selection?.path, "src/Button.tsx");
    f.terminal.input("j"); f.tui.renderNow();
    assert.equal(f.drawer.selection?.path, "z.ts");
    f.terminal.input("k"); f.tui.renderNow();
    f.update([files[1]!]); // src/other/ disappears and the tree compresses again.
    assert.equal(f.drawer.selection?.path, "src/Button.tsx");
    assert.match(stripVTControlCharacters(f.drawer.render(130)[3]!).split("│")[1]!, /^›   Button\.tsx/);
    f.terminal.columns = 60; f.terminal.resize(); f.tui.renderNow();
    assert.match(stripVTControlCharacters(f.drawer.render(60)[2]!), /‹ src\/Button\.tsx ›/);
    f.terminal.columns = 130; f.terminal.resize(); f.tui.renderNow();
    assert.equal(f.drawer.selection?.path, "src/Button.tsx");
  } finally { f.owner.dispose(); f.tui.stop(); }
});

test("addition and deletion counts align independently across mixed digit lengths", () => {
  const f = setup();
  try {
    const counts = [[65, 0], [154, 14], [62, 0], [11, 3], [31, 15]] as const;
    f.update(counts.map(([added, removed], i) => ({ ...change(`src/file${i}.ts`, 1), added, removed })));
    for (const width of [90, 130, 200]) {
      const cells = f.drawer.render(width).map(stripVTControlCharacters).slice(3, 8).map(line => line.split("│")[1]!);
      const endings = cells.map(cell => {
        const match = /(\+\d+)\s+−\d+/.exec(cell)!;
        return [match.index + match[1]!.length, match.index + match[0].length];
      });
      assert.ok(endings.every(([added, removed]) => added === endings[0]![0] && removed === endings[0]![1]));
      for (const [i, cell] of cells.entries()) {
        const [added, removed] = counts[i]!;
        assert.ok(cell.endsWith(`${`+${added}`.padStart(4)} ${`−${removed}`.padStart(3)} `));
        assert.equal(visibleWidth(cell), Math.min(56, Math.floor((width - 2) * 0.4)) + 1);
      }
    }
    assert.match(stripVTControlCharacters(f.drawer.render(130)[1]!), /5 files changed  \+323 −32/);
  } finally { f.owner.dispose(); f.tui.stop(); }
});

test("offscreen counts and limited markers reserve stable columns through scrolling", () => {
  const f = setup();
  try {
    const files = Array.from({ length: 30 }, (_, i) => ({ ...change(`src/file${i}.ts`, 1), added: 5, removed: 0 }));
    files[29] = { ...files[29]!, added: 1234, removed: 987, limited: true };
    f.update(files); f.drawer.open(); f.tui.renderNow();
    const cells = () => f.drawer.render(130).map(stripVTControlCharacters)
      .map(line => line.split("│")[1] ?? "").filter(cell => /\+\d+\s+−\d+/.test(cell) && !cell.includes("files changed"));
    const before = cells();
    assert.ok(before.length < files.length);
    assert.ok(before.every(cell => cell.endsWith("   +5   −0   ")), "offscreen widths and marker space are reserved");
    for (let i = 0; i < 29; i++) { f.drawer.handleInput("j"); f.tui.renderNow(); }
    const after = cells();
    assert.ok(after.at(-1)!.endsWith("+1234 −987 * "));
    assert.ok(after.slice(0, -1).every(cell => cell.endsWith("   +5   −0   ")));
    const endOfRemoved = (cell: string) => { const match = /−\d+/.exec(cell)!; return match.index + match[0].length; };
    assert.equal(endOfRemoved(before[0]!), endOfRemoved(after.at(-1)!));
  } finally { f.owner.dispose(); f.tui.stop(); }
});

test("tree directory and blank rows are inert; clicks select the displayed file", () => {
  const f = setup();
  try {
    f.update([change("src/a.ts", 1), change("src/b.ts", 1)]);
    const click = (y: number) => {
      f.terminal.input(`\x1b[<0;7;${y + 1}M`);
      f.terminal.input(`\x1b[<0;7;${y + 1}m`);
      f.tui.renderNow();
    };
    click(2); // src/
    assert.equal(f.drawer.selection?.path, "src/a.ts");
    assert.equal(f.tui.getFocusedComponent(), f.editor);
    click(4); // b.ts, after the directory and a.ts
    assert.equal(f.drawer.selection?.path, "src/b.ts");
    assert.equal(f.tui.getFocusedComponent(), f.owner);
    click(2); click(5); // Directory and blank padding must not change the selection.
    assert.equal(f.drawer.selection?.path, "src/b.ts");
    click(3);
    assert.equal(f.drawer.selection?.path, "src/a.ts");
  } finally { f.owner.dispose(); f.tui.stop(); }
});

test("tree scrolling counts directory rows and refreshes preserve independent wheel position", () => {
  const f = setup();
  try {
    const files = Array.from({ length: 20 }, (_, i) => change(`dir${i}/file.ts`, 1));
    f.update(files);
    const cells = () => f.drawer.render(130).map(stripVTControlCharacters).slice(2, -1).map(line => line.split("│")[1]!);
    const scroll = (amount: number) => {
      f.drawer.handleMouse({ type: "wheel", button: "none", x: 5, y: 3, screenX: 5, screenY: 3,
        width: 130, height: 20, shift: false, alt: false, ctrl: false, wheelDelta: amount });
      f.tui.renderNow();
    };
    scroll(100);
    assert.ok(cells().some(cell => cell.includes("dir19/")), "can scroll through all directory and file rows");
    assert.equal(f.drawer.selection?.path, "dir0/file.ts");
    const scrolled = cells();
    f.update([...files].reverse());
    assert.deepEqual(cells(), scrolled, "unchanged paths never snap wheel scrolling back to selection");
    assert.equal(f.drawer.offset, 0, "tree wheel does not scroll the preview");
    f.drawer.handleInput("j"); f.tui.renderNow();
    assert.equal(f.drawer.selection?.path, "dir1/file.ts");
    assert.ok(cells().some(cell => cell.startsWith("› ")), "keyboard navigation reveals its file row");
    for (let i = 0; i < 18; i++) { f.drawer.handleInput("j"); f.tui.renderNow(); }
    assert.equal(f.drawer.selection?.path, "dir19/file.ts");
    assert.ok(cells().some(cell => cell.startsWith("› ")));
    f.update([change("dir19/file.ts", 1)]);
    assert.equal(f.drawer.selection?.path, "dir19/file.ts");
    assert.match(cells()[0]!, /dir19\//);
    assert.match(cells()[1]!, /^›   file\.ts/);
  } finally { f.owner.dispose(); f.tui.stop(); }
});

test("clicks after tree scrolling use visible rows, not file indices", () => {
  const f = setup();
  try {
    f.terminal.rows = 12; f.terminal.resize();
    f.update(Array.from({ length: 5 }, (_, i) => change(`dir${i}/file.ts`, 1)));
    f.drawer.handleMouse({ type: "wheel", button: "none", x: 5, y: 3, screenX: 5, screenY: 3,
      width: 130, height: 6, shift: false, alt: false, ctrl: false, wheelDelta: 100 });
    f.tui.renderNow();
    const lines = f.drawer.render(130).map(stripVTControlCharacters);
    const directory = lines.findIndex(line => line.split("│")[1]?.includes("dir4/"));
    assert.ok(directory >= 2);
    const click = (y: number) => {
      f.terminal.input(`\x1b[<0;7;${y + 1}M`);
      f.terminal.input(`\x1b[<0;7;${y + 1}m`);
      f.tui.renderNow();
    };
    click(directory);
    assert.equal(f.drawer.selection?.path, "dir0/file.ts");
    click(directory + 1);
    assert.equal(f.drawer.selection?.path, "dir4/file.ts");
    f.terminal.input("k"); f.tui.renderNow();
    assert.equal(f.drawer.selection?.path, "dir3/file.ts");
    assert.ok(f.drawer.render(130).map(stripVTControlCharacters).some(line => line.split("│")[1]?.startsWith("› ")));
  } finally { f.owner.dispose(); f.tui.stop(); }
});

test("deep tree indentation and unsafe Unicode directory names fit narrow file columns", () => {
  const f = setup();
  try {
    const files = Array.from({ length: 20 }, (_, i) => change(`${"界👩‍💻é/".repeat(i)}bad\x1b[2J/file.ts`, 1));
    f.update(files); f.drawer.open();
    for (const width of [90, 130, 200]) {
      for (let i = 0; i < files.length; i++) {
        const lines = f.drawer.render(width);
        assert.ok(lines.every(line => visibleWidth(line) <= width));
        assert.ok(lines.every(line => !line.includes("\x1b[2J")));
        assert.ok(lines.map(stripVTControlCharacters).some(line => line.split("│")[1]?.match(/^› .*file\.ts\s+\+1 −1/)));
        f.drawer.handleInput("j");
      }
      for (let i = 0; i < files.length; i++) f.drawer.handleInput("k");
    }
  } finally { f.owner.dispose(); f.tui.stop(); }
});

test("new and modified diffs reopen without stealing focus, but unchanged polls do not", () => {
  const f = setup();
  try {
    f.update([]);
    assert.equal(f.drawer.render(130).length, 0);
    assert.equal(f.drawer.expanded, false);
    f.update([change()]);
    assert.equal(f.drawer.expanded, true);
    assert.ok(f.drawer.render(130).length > 1);
    assert.equal(f.tui.getFocusedComponent(), f.editor);
    f.terminal.input("a"); assert.deepEqual(f.typed, ["a"]);
    assert.equal(f.drawer.expanded, true);
    f.drawer.collapse();
    f.update([change()]);
    assert.equal(f.drawer.expanded, false, "an identical refresh respects temporary dismissal");
    f.update([{ ...change(), state: "staged" }]);
    assert.equal(f.drawer.expanded, false, "status alone is not a new diff");
    f.update([change("src/parser.ts", 41)]);
    assert.equal(f.drawer.expanded, true, "same-file edits reopen the drawer");
    assert.equal(f.tui.getFocusedComponent(), f.editor);
    f.drawer.collapse();
    f.update([change("src/parser.ts", 41), change("another.ts")]);
    assert.equal(f.drawer.expanded, true, "new files reopen the drawer");
    f.drawer.collapse();
    f.update([change("another.ts"), change("src/parser.ts", 41)]);
    assert.equal(f.drawer.expanded, false, "reordering does not reopen");
    f.update([change("another.ts")]);
    assert.equal(f.drawer.expanded, false, "removing a diff does not reopen");
    f.update([]);
    assert.equal(f.drawer.expanded, false);
    f.update([change()]);
    assert.equal(f.drawer.expanded, true);
    assert.equal(f.tui.getFocusedComponent(), f.editor);
  } finally { f.tui.stop(); }
});

test("errors do not acknowledge unseen diffs or reopen unchanged ones on recovery", () => {
  const f = setup();
  try {
    f.update([change()]); f.drawer.collapse();
    f.drawer.update({ changes: [change()], started: "", error: "Refresh failed" });
    assert.equal(f.drawer.expanded, false);
    f.update([change()]);
    assert.equal(f.drawer.expanded, false);
    f.drawer.update({ changes: [change("new.ts")], started: "", error: "Refresh failed" });
    assert.equal(f.drawer.expanded, false);
    f.update([change("new.ts")]);
    assert.equal(f.drawer.expanded, true);
    assert.equal(f.tui.getFocusedComponent(), f.editor);
  } finally { f.tui.stop(); }
});

test("suppressing the initial mount does not disable future automatic opening", () => {
  const f = setup();
  try {
    const drawer = new ChangesDrawer(f.tui, () => theme(), () => {}, false);
    drawer.update({ changes: [change()], started: "" });
    assert.equal(drawer.expanded, false);
    drawer.toggle();
    assert.equal(drawer.expanded, true);
    drawer.collapse();
    drawer.update({ changes: [change()], started: "" });
    assert.equal(drawer.expanded, false);
    drawer.update({ changes: [change("new.ts")], started: "" });
    assert.equal(drawer.expanded, true);
    assert.equal(f.tui.getFocusedComponent(), f.editor);
  } finally { f.tui.stop(); }
});

test("top-right auto-open toggle is clickable at both edges after resizing without collapsing or stealing focus", () => {
  const f = setup();
  try {
    f.update([change()]);
    let version = 40;
    for (const width of [130, 80, 60]) for (const edge of ["first", "last"]) {
      f.terminal.columns = width; f.terminal.resize(); f.tui.renderNow();
      const toggle = (state: "on" | "off") => {
        const lines = f.drawer.render(width).map(stripVTControlCharacters);
        const header = lines[1]!;
        const label = `[auto open ${state}]`;
        const start = header.indexOf(label);
        assert.ok(start >= 0, `missing ${label} at ${width}`);
        const x = start + (edge === "last" ? label.length - 1 : 0);
        const y = 1;
        f.terminal.input(`\x1b[<0;${x + 1};${y + 1}M`);
        f.terminal.input(`\x1b[<0;${x + 1};${y + 1}m`);
        f.tui.renderNow();
        assert.equal(f.drawer.expanded, true);
        assert.equal(f.tui.getFocusedComponent(), f.editor);
        assert.ok(stripVTControlCharacters(f.drawer.render(width)[1]!).endsWith(`(tab to close) [auto open ${state === "on" ? "off" : "on"}]│`));
      };
      toggle("on");
      f.drawer.collapse();
      f.update([change("src/parser.ts", ++version)]);
      assert.equal(f.drawer.expanded, false, "disabled auto-open keeps new work minimized");
      f.drawer.open(false); f.tui.renderNow();
      toggle("off");
      f.drawer.collapse();
      f.update([change("src/parser.ts", version)]);
      assert.equal(f.drawer.expanded, false, "turning auto-open back on does not replay already seen work");
      f.update([change("src/parser.ts", ++version)]);
      assert.equal(f.drawer.expanded, true);
      assert.equal(f.tui.getFocusedComponent(), f.editor);
    }
  } finally { f.tui.stop(); }
});


test("combined header uses the native footer dim color in both states, including unframed views", () => {
  const f = setup();
  let base = theme();
  const drawer = new ChangesDrawer(f.tui, () => base);
  try {
    drawer.update({ changes: [change()], started: "" });
    for (const mode of ["truecolor", "256color"] as const) for (const code of [32, 35]) {
      base = theme(code, mode); drawer.invalidate();
      for (const rows of [40, 4]) for (const expanded of [false, true]) {
        f.terminal.rows = rows;
        if (expanded) drawer.open(false); else drawer.collapse();
        const y = rows === 40 ? 1 : 0;
        for (const state of ["on", "off"] as const) {
          const rendered = drawer.render(100);
          const header = stripVTControlCharacters(rendered[y]!);
          const toggle = `[auto open ${state}]`;
          const label = `(tab to ${expanded ? "close" : "open"}) ${toggle}`;
          assert.ok(rendered[y]!.includes(base.fg("dim", label)), "same foreground as Pi's footer, no contrast boost");
          assert.ok(!rendered[y]!.includes(drawerPalette(base).fg("dim", label)));
          assert.ok(header.endsWith(label + (rows === 40 ? "│" : "")));
          const x = header.indexOf(toggle) + (state === "on" ? toggle.length - 1 : 0);
          drawer.handleMouse({ type: "click", button: "left", x, y, screenX: x, screenY: y,
            width: 100, height: rendered.length, shift: false, alt: false, ctrl: false });
          assert.equal(drawer.expanded, expanded, "auto-open never expands or collapses the drawer");
          assert.equal(f.tui.getFocusedComponent(), f.editor);
          assert.ok(stripVTControlCharacters(drawer.render(100)[y]!).includes(`[auto open ${state === "on" ? "off" : "on"}]`));
        }
        const x = stripVTControlCharacters(drawer.render(100)[y]!).indexOf("(tab to");
        drawer.handleMouse({ type: "click", button: "left", x, y, screenX: x, screenY: y,
          width: 100, height: drawer.render(100).length, shift: false, alt: false, ctrl: false });
        assert.equal(drawer.expanded, !expanded, "tab hint remains a drawer toggle, not an auto-open target");
        drawer.collapse();
      }
    }
    f.terminal.rows = 40;
    drawer.open(false);
    drawer.render(100);
    assert.ok(drawer.render(30).every((line) => !stripVTControlCharacters(line).includes("auto open")));
    drawer.handleMouse({ type: "click", button: "left", x: 28, y: 1, screenX: 28, screenY: 1,
      width: 30, height: 20, shift: false, alt: false, ctrl: false });
    assert.equal(drawer.expanded, false, "no stale toggle hitbox after shrinking");
    assert.match(stripVTControlCharacters(drawer.render(100)[1]!), /\(tab to open\) \[auto open on\]/);
  } finally { drawer.dispose(); f.tui.stop(); }
});

for (const mode of ["fullscreen", "regular"] as const)
test(`auto-open can be toggled from the keyboard in ${mode} mode`, () => {
  const f = setup(mode);
  try {
    f.update([change()]); f.drawer.open(); f.tui.renderNow();
    f.terminal.input("a");
    assert.equal(f.drawer.expanded, true);
    assert.match(stripVTControlCharacters(f.drawer.render(130)[1]!), /\[auto open off\]/);
    assert.deepEqual(f.typed, []);
    f.drawer.collapse(); f.update([change("new.ts")]);
    assert.equal(f.drawer.expanded, false);
    f.drawer.open(); f.tui.renderNow();
    f.terminal.input("a");
    assert.match(stripVTControlCharacters(f.drawer.render(130)[1]!), /\[auto open on\]/);
    f.drawer.collapse(); f.update([change("new.ts", 41)]);
    assert.equal(f.drawer.expanded, true);
    assert.equal(f.tui.getFocusedComponent(), f.editor);
  } finally { f.tui.stop(); }
});

test("click opens the top overlay, wheel scrolls only its preview, Escape restores the editor", () => {
  const f = setup();
  try {
    f.update([change()]);
    f.drawer.collapse(); f.tui.renderNow();
    assert.ok(f.tui instanceof TuiAltScreen);
    const row = f.tui.getScreenLines().findIndex((line) => stripVTControlCharacters(line).includes("1 file changed"));
    assert.ok(row >= 0);
    const click = (x: number, y: number) => {
      f.terminal.input(`\x1b[<0;${x + 1};${y + 1}M`);
      f.terminal.input(`\x1b[<0;${x + 1};${y + 1}m`);
      f.tui.renderNow();
    };
    click(80, row); // Summary background, outside the top-right auto-open toggle.
    assert.equal(f.drawer.expanded, true);
    assert.equal(f.tui.getFocusedComponent(), f.owner);
    const expandedRow = f.tui.getScreenLines().findIndex((line) => stripVTControlCharacters(line).includes("1 file changed"));
    const transcriptTop = f.tui.viewportTop;
    f.terminal.input(`\x1b[<65;100;${expandedRow + 4}M`);
    assert.ok(f.drawer.offset > 0);
    assert.equal(f.tui.viewportTop, transcriptTop);
    f.terminal.input("\x1b");
    assert.equal(f.drawer.expanded, true);
    assert.equal(f.tui.getFocusedComponent(), f.editor);
  } finally { f.tui.stop(); }
});


for (const width of [60, 130]) for (const copyOnSelect of [true, false])
test(`preview drag uses native highlight and clipboard at width ${width}, copy-on-select ${copyOnSelect}`, async () => {
  const f = setup();
  try {
    assert.ok(f.tui instanceof TuiAltScreen);
    f.tui.setCopyOnSelect(copyOnSelect);
    f.terminal.columns = width; f.terminal.resize();
    f.update([change()]);
    const lines = f.tui.getScreenLines().map(stripVTControlCharacters);
    const y = lines.findIndex(line => line.includes("old line 0"));
    const x = lines[y]!.indexOf("old line 0");
    assert.ok(x >= 0 && y >= 0);
    const mouse = (button: number, col: number, row: number, release = false) => {
      f.terminal.input(`\x1b[<${button};${col + 1};${row + 1}${release ? "m" : "M"}`);
      f.tui.renderNow();
    };
    const copies = () => f.terminal.writes.flatMap(write =>
      [...write.matchAll(/\x1b\]52;c;([^\x07]*)\x07/g)].map(match => Buffer.from(match[1]!, "base64").toString()));
    mouse(0, x, y);
    mouse(32, x + 9, y);
    assert.equal(f.tui.hasActiveSelection(), true);
    assert.ok(f.tui.getScreenLines()[y]!.includes("\x1b[7m"), "native inverse highlight is visible");
    mouse(0, x + 9, y, true);
    assert.deepEqual(copies(), copyOnSelect ? ["old line 0"] : []);
    assert.equal(await f.tui.copyActiveSelectionToClipboard(), true);
    assert.equal(copies().at(-1), "old line 0", "copies preview text, not the covered transcript");
    assert.equal(f.tui.getFocusedComponent(), f.editor, "dragging does not take keyboard focus");
    assert.equal(f.drawer.offset, 0);
    assert.equal(f.drawer.expanded, true);

    // A plain click still focuses the drawer; paste still goes back to the editor.
    mouse(0, x + 2, y + 1); mouse(0, x + 2, y + 1, true);
    assert.equal(f.tui.getFocusedComponent(), f.owner);
    assert.equal(f.tui.hasActiveSelection(), false);
    const paste = "\x1b[200~copied text\x1b[201~";
    f.terminal.input(paste);
    assert.deepEqual(f.typed, [paste]);
    assert.equal(f.tui.getFocusedComponent(), f.editor);
    assert.equal(f.drawer.expanded, true);
  } finally { f.owner.dispose(); f.tui.stop(); }
});

for (const width of [60, 130])
test(`preview supports native word/line selection and drags ending on borders at width ${width}`, () => {
  const f = setup();
  try {
    assert.ok(f.tui instanceof TuiAltScreen);
    f.terminal.columns = width; f.terminal.resize();
    f.update([change()]);
    const lines = f.tui.getScreenLines().map(stripVTControlCharacters);
    const y = lines.findIndex(line => line.includes("old line 0"));
    const x = lines[y]!.indexOf("old line 0");
    const mouse = (button: number, col: number, row: number, release = false) => {
      f.terminal.input(`\x1b[<${button};${col + 1};${row + 1}${release ? "m" : "M"}`);
      f.tui.renderNow();
    };
    const copies = () => f.terminal.writes.flatMap(write =>
      [...write.matchAll(/\x1b\]52;c;([^\x07]*)\x07/g)].map(match => Buffer.from(match[1]!, "base64").toString()));
    for (let i = 0; i < 2; i++) { mouse(0, x + 1, y); mouse(0, x + 1, y, true); }
    assert.equal(f.tui.hasActiveSelection(), true);
    assert.equal(copies().at(-1), "old");
    mouse(0, x + 1, y); mouse(0, x + 1, y, true);
    assert.equal(copies().at(-1), lines[y]!.trimEnd(), "triple-click uses Pi's visible-screen line selection");

    mouse(0, x, y + 1); mouse(32, width - 1, y + 1); mouse(0, width - 1, y + 1, true);
    assert.match(copies().at(-1)!, /^old line 1\s*│$/);
    assert.equal(f.tui.hasActiveSelection(), true);
    assert.equal(f.drawer.expanded, true, "releasing a drag on the frame does not toggle it");

    const count = copies().length;
    mouse(0, x + 4, y + 1); mouse(32, x, y); mouse(0, x, y, true);
    assert.equal(copies().length, count + 1);
    assert.equal(copies().at(-1), [lines[y]!.slice(x).trimEnd(), lines[y + 1]!.slice(0, x + 5).trimEnd()].join("\n"),
      "reverse multiline selection follows native visible-screen semantics");
  } finally { f.owner.dispose(); f.tui.stop(); }
});

test("summary is left-aligned and only hunk navigation is hinted", () => {
  for (const mode of ["fullscreen", "regular"] as const) {
    const f = setup(mode);
    try {
      f.update([change()]);
      for (const width of [30, 60, 130]) {
        for (const focused of [false, true]) {
          f.drawer.focused = focused;
          const lines = f.drawer.render(width).map(stripVTControlCharacters);
          assert.match(lines[1]!, /^│▾ 1 file changed  \+40 −40/);
          assert.ok(lines.every((line) => !line.includes("n/N hunks")));
          if (width >= 60) assert.match(lines[2]!, /Hunk 1\/1 \(n\/N\)/);
          if (width >= 60) assert.match(lines[1]!, /\(tab to close\) \[auto open on\]│$/);
          else assert.doesNotMatch(lines[1]!, /auto open|tab to/);
        }
        f.drawer.collapse();
        assert.match(stripVTControlCharacters(f.drawer.render(width)[1]!), /^│▸ 1 file changed  \+40 −40/);
        f.drawer.open(false);
      }
    } finally { f.tui.stop(); }
  }
});

test("summary bolds the file count label, pluralizes it and keeps paused status", () => {
  const f = setup();
  try {
    for (const count of [0, 1, 2]) {
      f.update(Array.from({ length: count }, (_, i) => change(`${i}.ts`, 1)));
      f.drawer.open(false);
      const label = `${count} ${count === 1 ? "file" : "files"} changed`;
      const header = f.drawer.render(130)[1]!;
      assert.ok(header.includes(`\x1b[1m${label}\x1b[22m`));
      assert.match(stripVTControlCharacters(header), new RegExp(`^│▾ ${label}  \\+${count} −${count}`));
    }
    f.drawer.update({ changes: [change()], started: "", error: "Refresh failed" });
    assert.match(stripVTControlCharacters(f.drawer.render(130)[1]!), /1 file changed · paused/);
  } finally { f.tui.stop(); }
});

test("collapsed summaries match the expanded frame and every row reopens the drawer", () => {
  const f = setup();
  try {
    f.update([change()]);
    for (const width of [130, 60]) {
      f.terminal.columns = width; f.terminal.resize();
      f.drawer.open(false);
      const expanded = f.drawer.render(width);
      for (const y of [0, 1, 2]) for (const x of [0, Math.floor(width / 2), width - 1]) {
        f.drawer.collapse(); f.tui.renderNow();
        const collapsed = f.drawer.render(width);
        assert.equal(collapsed.length, 3);
        assert.equal(collapsed[0], expanded[0]);
        assert.equal(collapsed[2], expanded.at(-1));
        assert.match(stripVTControlCharacters(collapsed[1]!), /^│▸ 1 file changed.*│$/);
        assert.ok(collapsed.every((line) => visibleWidth(line) === width));
        f.terminal.input(`\x1b[<0;${x + 1};${y + 1}M`);
        f.terminal.input(`\x1b[<0;${x + 1};${y + 1}m`);
        f.tui.renderNow();
        assert.equal(f.drawer.expanded, true);
        assert.equal(f.tui.getFocusedComponent(), f.owner);
      }
    }
    f.drawer.collapse();
    for (const rows of [4, 5, 6, 8, 40]) {
      f.terminal.rows = rows;
      for (const width of [1, 2, 3, 60]) {
        const lines = f.drawer.render(width);
        assert.equal(lines.length, rows >= 6 && width >= 3 ? 3 : 1);
        assert.ok(lines.length <= Math.floor(rows / 2));
        assert.ok(lines.every((line) => visibleWidth(line) === width));
      }
    }
  } finally { f.tui.stop(); }
});

test("the full-width background bar toggles at left, center and right after resizing", () => {
  const f = setup();
  try {
    f.update([change()]);
    assert.ok(f.tui instanceof TuiAltScreen);
    const tui = f.tui;
    const clickHeader = (x: number) => {
      tui.renderNow();
      const row = tui.getScreenLines().findIndex((line) => stripVTControlCharacters(line).includes("1 file changed"));
      assert.ok(row >= 0);
      f.terminal.input(`\x1b[<0;${x + 1};${row + 1}M`);
      f.terminal.input(`\x1b[<0;${x + 1};${row + 1}m`);
      tui.renderNow();
    };
    for (const width of [130, 60]) {
      f.terminal.columns = width;
      f.terminal.resize();
      f.drawer.collapse();
      for (const x of [0, Math.floor(width / 2), width - 1]) {
        clickHeader(x);
        assert.equal(f.drawer.expanded, true);
        assert.equal(tui.getFocusedComponent(), f.owner);
        clickHeader(x);
        assert.equal(f.drawer.expanded, false);
        assert.equal(tui.getFocusedComponent(), f.editor);
      }
    }
  } finally { f.tui.stop(); }
});

test("footer and divider both collapse and restore focus after resizing, including short states", () => {
  const f = setup();
  try {
    f.update([change()]);
    const click = (x: number, y: number) => {
      f.terminal.input(`\x1b[<0;${x + 1};${y + 1}M`);
      f.terminal.input(`\x1b[<0;${x + 1};${y + 1}m`);
      f.tui.renderNow();
    };
    for (const [width, rows] of [[130, 40], [60, 24], [90, 12]] as const) {
      f.terminal.columns = width; f.terminal.rows = rows;
      f.terminal.resize();
      for (const limited of [false, true]) for (const focused of [false, true])
        for (const x of [0, Math.floor(width / 2), width - 1]) for (const bottomOffset of limited ? [1, 2] : [1]) {
          f.update([{ ...change(), limited }]);
          f.drawer.open(focused); f.tui.renderNow();
          const lines = f.drawer.render(width);
          assert.ok(lines.length > 1);
          click(x, lines.length - bottomOffset);
          assert.equal(f.drawer.expanded, false);
          assert.equal(f.tui.getFocusedComponent(), f.editor);
          assert.equal(f.drawer.selection?.path, "src/parser.ts", "footer is not a file row");
        }
      f.update([change()]); f.drawer.open(false); f.tui.renderNow();
      click(Math.floor(width / 2), f.drawer.render(width).length - 2);
      assert.equal(f.drawer.expanded, true, "the freed footer row is diff content, not a collapse target");
      click(0, f.drawer.render(width).length - 1);
    }
    for (const error of [undefined, "Refresh paused"]) for (const footerRow of [3, 4]) {
      f.drawer.update({ changes: [], started: "", error });
      f.drawer.open(); f.tui.renderNow();
      assert.equal(f.drawer.render(90).length, 5);
      click(0, footerRow);
      assert.equal(f.drawer.expanded, false);
      assert.equal(f.tui.getFocusedComponent(), f.editor);
    }
    f.terminal.rows = 8; f.terminal.resize();
    f.update([change()]); f.drawer.open(); f.tui.renderNow();
    assert.equal(f.drawer.render(90).length, 3);
    click(0, 3); // Outside the framed summary: no invisible footer target.
    assert.equal(f.drawer.expanded, true);
    click(0, 0);
    assert.equal(f.drawer.expanded, false);
  } finally { f.tui.stop(); }
});

test("framed pointer coordinates preserve file selection and scrolling; side borders stay inert", () => {
  const f = setup();
  try {
    f.update([change("a.ts"), change("b.ts")]);
    const click = (x: number, y: number) => {
      f.terminal.input(`\x1b[<0;${x + 1};${y + 1}M`);
      f.terminal.input(`\x1b[<0;${x + 1};${y + 1}m`);
      f.tui.renderNow();
    };
    click(2, 3); // Second file: top border + summary + first file.
    assert.equal(f.drawer.selection?.path, "b.ts");
    for (const x of [0, 129]) click(x, 2);
    assert.equal(f.drawer.selection?.path, "b.ts", "side borders cannot select the first file");
    const fileEnd = stripVTControlCharacters(f.drawer.render(130)[2]!).indexOf("│", 1) - 1;
    click(fileEnd, 2); // Immediately beyond the file column (including its left border).
    assert.equal(f.drawer.selection?.path, "b.ts");
    f.terminal.input(`\x1b[<65;${fileEnd};4M`); // Last column of the file list (SGR is 1-based).
    assert.equal(f.drawer.offset, 0);
    f.terminal.input(`\x1b[<65;${fileEnd + 1};4M`); // First column outside the file list.
    assert.ok(f.drawer.offset > 0);
    click(fileEnd - 1, 2);
    assert.equal(f.drawer.selection?.path, "a.ts");
    f.terminal.columns = 60; f.terminal.resize(); f.tui.renderNow();
    click(40, 2); // Narrow-view title is one row lower inside the frame.
    assert.equal(f.drawer.selection?.path, "b.ts");
    for (const x of [0, 59]) click(x, 2);
    assert.equal(f.drawer.selection?.path, "b.ts");
    click(20, 2);
    assert.equal(f.drawer.selection?.path, "a.ts");
    click(30, 0); // Top border and summary are both toggle targets.
    assert.equal(f.drawer.expanded, false);
    click(30, 0);
    assert.equal(f.drawer.expanded, true);
    click(30, 1);
    assert.equal(f.drawer.expanded, false);
    assert.equal(f.tui.getFocusedComponent(), f.editor);
  } finally { f.tui.stop(); }
});

for (const mode of ["fullscreen", "regular"] as const)
test(`typing and submitting leave the drawer open in ${mode} mode`, () => {
  const f = setup(mode);
  try {
    f.update([change()]);
    const keys = ["x", "q", "h", "l", "\x1b[C", "\x1b[D", "\x1b[104u", "\x1b[108u", "\x1b[113u", "\x1b[200~pasted\ttext\x1b[201~", "\r"];
    for (const key of keys) {
      f.drawer.open(); f.tui.renderNow();
      f.terminal.input(key);
      assert.equal(f.drawer.expanded, true);
      assert.equal(f.tui.getFocusedComponent(), f.editor);
    }
    assert.deepEqual(f.typed, keys);
  } finally { f.owner.dispose(); f.tui.stop(); }
});

for (const mode of ["fullscreen", "regular"] as const)
test(`Tab opens with focus, closes to the prompt and cleans up in ${mode} mode`, () => {
  const f = setup(mode);
  try {
    f.update([]); f.terminal.input("\t");
    assert.deepEqual(f.typed.splice(0), ["\t"], "no drawer: native Tab");
    f.update([change()]);
    for (const tab of ["\t", "\x1b[9u"]) {
      f.terminal.input(tab); f.tui.renderNow();
      assert.equal(f.drawer.expanded, false);
      assert.match(stripVTControlCharacters(f.drawer.render(130)[1]!), /\(tab to open\) \[auto open on\]│$/);
      f.terminal.input(tab); f.tui.renderNow();
      assert.equal(f.drawer.expanded, true);
      assert.equal(f.tui.getFocusedComponent(), f.owner, "opening with Tab focuses file navigation");
    }
    f.terminal.input("\x1b[Z");
    f.terminal.input("\x1b[9;2u");
    assert.deepEqual(f.typed.splice(0), ["\x1b[Z", "\x1b[9;2u"], "Shift+Tab remains native");
    f.editor.isShowingAutocomplete = () => true;
    f.terminal.input("\t");
    assert.deepEqual(f.typed.splice(0), ["\t"], "visible completions keep Tab");
    assert.equal(f.drawer.expanded, true);
    f.editor.isShowingAutocomplete = () => false;
    const dialog = { ...f.editor };
    const overlay = f.tui.showOverlay(dialog);
    f.terminal.input("\t");
    assert.deepEqual(f.typed.splice(0), ["\t"], "even an editor-like overlay keeps Tab");
    assert.equal(f.drawer.expanded, true);
    overlay.hide();
    const selector = { render: () => ["Selector"], invalidate() {}, handleInput: (data: string) => f.typed.push(data) };
    f.tui.setFocus(selector); f.terminal.input("\t");
    assert.deepEqual(f.typed.splice(0), ["\t"], "non-overlay selectors keep Tab");
    assert.equal(f.drawer.expanded, true);
    f.tui.setFocus(f.editor);
    f.drawer.open(); f.tui.renderNow();
    f.terminal.input("\t");
    assert.equal(f.drawer.expanded, false, "Tab also closes a focused drawer");
    assert.equal(f.tui.getFocusedComponent(), f.editor);
    assert.deepEqual(f.typed, []);
    f.owner.dispose(); f.owner.dispose();
    f.terminal.input("\t");
    assert.deepEqual(f.typed, ["\t"], "disposal removes the listener even before redraw");
  } finally { f.owner.dispose(); f.tui.stop(); }
});

test("preserves file selection and scroll position across refreshes", () => {
  const f = setup();
  try {
    f.update([change("a.ts"), change("b.ts")]); f.drawer.open(); f.drawer.render(130);
    f.drawer.handleInput("j");
    f.drawer.handleMouse({ type: "wheel", button: "none", x: 100, y: 3, screenX: 100, screenY: 3,
      width: 130, height: 20, shift: false, alt: false, ctrl: false, wheelDelta: 2 });
    assert.equal(f.drawer.offset, 2);
    const offset = f.drawer.offset;
    f.update([change("a.ts"), change("b.ts"), change("c.ts")]);
    assert.equal(f.drawer.selection?.path, "b.ts"); assert.equal(f.drawer.offset, offset);
    f.drawer.collapse(); f.update([change("a.ts", 50)]);
    assert.equal(f.drawer.expanded, true);
    assert.equal(f.tui.getFocusedComponent(), f.editor);
  } finally { f.tui.stop(); }
});


test("up/down and j/k select files rather than scrolling the diff", () => {
  for (const mode of ["fullscreen", "regular"] as const) {
    const f = setup(mode);
    try {
      f.update([change("a.ts"), change("b.ts")]);
      f.drawer.open(); f.tui.renderNow();
      const nextKeys = ["\x1b[B", "j", "\x1b[106u"];
      const previousKeys = ["\x1b[A", "k", "\x1b[107u"];
      for (const next of nextKeys) {
        for (const previous of previousKeys) {
          f.terminal.input(previous);
          assert.equal(f.drawer.selection?.path, "a.ts");
          f.terminal.input(next);
          assert.equal(f.drawer.selection?.path, "b.ts");
          assert.equal(f.drawer.offset, 0);
          f.terminal.input(next);
          assert.equal(f.drawer.selection?.path, "b.ts"); // Clamp at the last file.
          assert.equal(f.drawer.offset, 0);
          f.terminal.input(previous);
          assert.equal(f.drawer.selection?.path, "a.ts");
          assert.equal(f.drawer.offset, 0);
        }
      }
      assert.equal(f.drawer.expanded, true);
      assert.deepEqual(f.typed, []);
    } finally { f.tui.stop(); }
  }
});

test("renders narrow widths, Unicode, tiny heights and live theme changes safely", () => {
  const f = setup();
  try {
    f.update([change("src/界👩‍💻é.ts")]); f.drawer.open();
    for (const rows of [4, 5, 6, 8, 10, 12, 20, 40, 100]) {
      f.terminal.rows = rows;
      for (const width of [1, 2, 8, 20, 60, 89, 90, 130, 200]) {
        const lines = f.drawer.render(width);
        const ceiling = rows - Math.max(Math.min(8, Math.ceil(rows / 2)), 3);
        const height = Math.min(Math.floor(rows / 2), ceiling);
        const framed = height >= 3 && width >= 3;
        assert.equal(lines.length, framed ? (height >= 6 ? height : 3) : 1);
        if (framed) {
          const plain = lines.map(stripVTControlCharacters);
          assert.equal(plain[0], `╭${"─".repeat(width - 2)}╮`);
          assert.equal(plain.at(-1), `╰${"─".repeat(width - 2)}╯`);
          assert.ok(plain.slice(1, -1).every((line) => line.startsWith("│") && line.endsWith("│")));
        }
        assert.ok(lines.every((line) => visibleWidth(line) <= width), `overflow at ${width}×${rows}`);
      }
    }
    const before = f.drawer.render(130).join("\n"); f.switchTheme();
    const after = f.drawer.render(130).join("\n");
    assert.notEqual(before, after);
    assert.ok(after.includes(drawerPalette(theme(35)).fg("muted", "").split("\x1b[39m")[0]!));
  } finally { f.tui.stop(); }
});

test("doesn't render terminal control sequences from paths or code", () => {
  const f = setup();
  try {
    const item = change("bad\x1b]52;c;ATTACK\x07.ts");
    item.rows.push({ kind: "added", text: "\x1b[2J\x1b]8;;evil\x07\u202e" });
    f.update([item]); f.drawer.open();
    assert.equal(f.drawer.render(130).join("\n").includes("\x1b]52"), false);
    assert.equal(safeText(item.rows.at(-1)!.text).includes("\x1b"), false);
    assert.equal(safeText("a\nb\tc"), "a↵b  c");
  } finally { f.tui.stop(); }
});

test("keyboard navigation works in regular mode without taking over the renderer", () => {
  const f = setup("regular");
  try {
    f.update([change("a.ts"), change("b.ts")]); f.drawer.open(); f.tui.renderNow();
    f.terminal.input("j"); assert.equal(f.drawer.selection?.path, "b.ts");
    f.terminal.input("\x1b"); assert.equal(f.tui.getFocusedComponent(), f.editor);
  } finally { f.tui.stop(); }
});

test("disposal restores focus and leaves unrelated overlays intact", () => {
  const f = setup();
  try {
    f.update([change()]); f.drawer.open();
    const panel = { render: () => ["Other extension"], invalidate() {} };
    const overlay = f.tui.showOverlay(panel);
    f.owner.dispose();
    assert.equal(f.tui.hasOverlay(), true);
    assert.equal(overlay.isFocused(), true);
    overlay.hide();
    assert.equal(f.tui.hasOverlay(), false);
    assert.equal(f.tui.getFocusedComponent(), f.editor);
  } finally { f.tui.stop(); }
});


test("header counts a file once when a separate staged version is shown", () => {
  const f = setup();
  try {
    const working = change("file.ts", 3);
    const staged = { ...change("file.ts", 2), id: "index:file.ts", state: "staged version" };
    f.update([working, staged]);
    const header = stripVTControlCharacters(f.drawer.render(130)[1]!);
    assert.match(header, /1 file changed/);
    assert.match(header, /\+3 −3/);
    f.drawer.open();
    assert.match(stripVTControlCharacters(f.drawer.render(130).join("\n")), /\[index\]/);
  } finally { f.tui.stop(); }
});


test("frame, header, body and footer share one surface, including collapsed, error and empty states", () => {
  const f = setup();
  try {
    f.update([change("first.ts", 1), change("second.ts", 1)]);
    const surface = backgroundAnsi(theme().colors.customMessageBg, "truecolor");
    const body = bodyBackgroundAnsi(theme());
    const lines = f.drawer.render(130);
    const checkSurfaces = (rendered: string[]) => {
      const side = body + drawerPalette(theme()).fg("borderMuted", "│");
      assert.equal(stripVTControlCharacters(rendered[0]!), `╭${"─".repeat(128)}╮`);
      assert.ok(rendered[1]!.startsWith(side + body));
      assert.ok(rendered.at(-2)!.startsWith(side + body));
      assert.ok(rendered[0]!.startsWith(body));
      assert.ok(rendered.at(-1)!.startsWith(body));
      assert.equal(stripVTControlCharacters(rendered.at(-1)!), `╰${"─".repeat(128)}╯`);
      for (const line of rendered.slice(1, -1)) {
        assert.ok(line.startsWith(side + body));
        assert.ok(line.endsWith(side + "\x1b[49m"), "right border restores the body background after highlights");
        assert.ok(!line.includes(surface), "raw compaction color is not painted anywhere inside the frame");
      }
      assert.ok(rendered.every((line) => line.endsWith("\x1b[49m") && visibleWidth(line) === 130));
    };
    checkSurfaces(lines);
    assert.ok(lines.some((line) => line.includes(backgroundAnsi(drawerPalette(theme()).selection, "truecolor"))), "selected row uses a surface-relative highlight");
    f.drawer.collapse();
    checkSurfaces(f.drawer.render(130));
    f.drawer.open(); f.drawer.update({ changes: [], started: "", error: "Refresh paused" });
    checkSurfaces(f.drawer.render(130));
    f.drawer.update({ changes: [], started: "" });
    checkSurfaces(f.drawer.render(130));
    f.drawer.collapse();
    assert.deepEqual(f.drawer.render(130), []);
  } finally { f.tui.stop(); }
});

test("the shared surface follows themes and terminal color mode", () => {
  const f = setup();
  try {
    f.update([change()]);
    const dark = f.drawer.render(130)[1]!;
    f.switchTheme();
    const lightTheme = theme(35);
    const light = f.drawer.render(130)[1]!;
    const surface = bodyBackgroundAnsi(lightTheme);
    assert.ok(light.includes(surface));
    assert.notEqual(light, dark);
    const indexedTheme = theme(35, "256color");
    const drawer = new ChangesDrawer(f.tui, () => indexedTheme);
    drawer.update({ changes: [change()], started: "" });
    assert.ok(drawer.render(130).every((line) => line.startsWith(bodyBackgroundAnsi(indexedTheme))));
    assert.ok(f.drawer.render(130).every((line) => line.startsWith(surface)));
  } finally { f.tui.stop(); }
});


test("recent filenames are accented independently of selection; narrow views and summaries keep the cue", () => {
  const f = setup();
  try {
    const recent = { ...change("src/recent.ts", 1), recent: { hunks: [0], rows: [] } };
    const older = change("src/older.ts", 1);
    f.update([older, recent]);
    let lines = f.drawer.render(130);
    assert.ok(lines.some((line) => line.includes(drawerPalette(theme()).fg("mdListBullet", theme().bold("recent.ts")))));
    assert.ok(!lines.some((line) => line.includes(theme().bold("older.ts"))));
    assert.match(stripVTControlCharacters(lines[1]!), /1 since your message/);
    f.drawer.handleInput("j");
    lines = f.drawer.render(70);
    assert.ok(lines[2]!.includes(drawerPalette(theme()).fg("mdListBullet", "‹ src/recent.ts ›  2/2 · unstaged")));
    f.drawer.collapse();
    assert.match(stripVTControlCharacters(f.drawer.render(130)[1]!), /1 since your message/);
    f.update([older, { ...recent, recent: undefined }]);
    assert.equal(f.drawer.expanded, false);
    assert.doesNotMatch(stripVTControlCharacters(f.drawer.render(130)[1]!), /since your message/);
    for (const width of [1, 2, 20, 60, 90, 130]) {
      f.update([older, recent]); f.drawer.open(false);
      assert.ok(f.drawer.render(width).every((line) => visibleWidth(line) <= width));
    }
  } finally { f.tui.stop(); }
});


test("n/N wrap hunks with plain and Kitty keys; p returns to the editor", () => {
  const f = setup();
  try {
    const item = hunkedChange("src/parser.ts", [0, 12]);
    f.update([item]); f.drawer.open(); f.tui.renderNow();
    for (const [next, previous] of [["n", "N"], ["\x1b[110u", "\x1b[110;2u"]]) {
      for (const [key, offset, hunk] of [[next, 12, 2], [next, 0, 1], [previous, 12, 2], [previous, 0, 1]] as const) {
        f.terminal.input(key!);
        assert.equal(f.drawer.offset, offset);
        assert.match(stripVTControlCharacters(f.drawer.render(130)[2]!), new RegExp(`Hunk ${hunk}/2`));
      }
      assert.equal(f.drawer.expanded, true);
      assert.equal(f.drawer.selection?.id, item.id);
    }
    assert.match(stripVTControlCharacters(f.drawer.render(130)[2]!), /Hunk \d\/2 \(n\/N\)/);
    f.terminal.input("p");
    assert.equal(f.drawer.expanded, true);
    assert.equal(f.tui.getFocusedComponent(), f.editor);
    assert.deepEqual(f.typed, ["p"]);
  } finally { f.tui.stop(); }
});


test("hunk position precedes the selected path and status in wide and narrow layouts", () => {
  const f = setup();
  try {
    f.update([hunkedChange()]);
    for (const width of [60, 130]) {
      const lines = f.drawer.render(width).map(stripVTControlCharacters);
      assert.match(lines[2]!, width >= 90
        ? /Hunk 1\/3 \(n\/N\) · src\/parser\.ts · unstaged/
        : /Hunk 1\/3 \(n\/N\) · ‹ src\/parser\.ts ›  1\/1 · unstaged/);
      assert.doesNotMatch(lines.at(-2)!, /\d+–\d+\/\d+/);
      assert.ok(lines.every((line) => !line.includes("n/N hunks")));
    }
  } finally { f.tui.stop(); }
});

test("cycling counts every hunk even when final hunks share a clamped viewport", () => {
  for (const [starts, rows] of [[[0, 8, 12], 14], [[0, 12, 16], 20]] as const) {
    const f = setup();
    try {
      f.update([hunkedChange("src/parser.ts", [...starts], rows)]);
      f.drawer.open();
      const position = (n: number) => assert.match(stripVTControlCharacters(f.drawer.render(130)[2]!), new RegExp(`Hunk ${n}/3`));
      position(1);
      f.drawer.handleInput("n"); position(2);
      const offset = f.drawer.offset;
      f.drawer.handleInput("n"); position(3);
      assert.equal(f.drawer.offset, offset, "distinct hunks can have the same scroll offset");
      f.drawer.handleInput("n"); position(1);
      f.drawer.handleInput("N"); position(3);
      f.drawer.handleInput("N"); position(2);
      f.drawer.handleInput("N"); position(1);
      f.drawer.handleInput("N"); position(3);
      f.terminal.rows = 12;
      position(3);
      assert.equal(f.drawer.offset, starts[2], "resize keeps the selected hunk visible");
    } finally { f.tui.stop(); }
  }
});

test("wheel scrolling updates the hunk anchor and subsequent navigation wraps from it", () => {
  const f = setup();
  try {
    f.update([hunkedChange()]); f.drawer.open();
    const wheel = (amount: number) => f.drawer.handleMouse({ type: "wheel", button: "none", x: 100, y: 3,
      screenX: 100, screenY: 3, width: 130, height: 20, shift: false, alt: false, ctrl: false, wheelDelta: amount });
    const position = (n: number) => assert.match(stripVTControlCharacters(f.drawer.render(130)[2]!), new RegExp(`Hunk ${n}/3`));
    wheel(13); position(2);
    f.drawer.handleInput("n"); position(3);
    assert.equal(f.drawer.offset, 24);
    f.drawer.handleInput("N"); position(2);
    wheel(-1); position(1);
    f.drawer.handleInput("N"); position(3);
    f.drawer.handleInput("n"); position(1);
  } finally { f.tui.stop(); }
});

test("hunk selection survives file switches and unchanged refreshes, but reconciles changed or removed files", () => {
  const f = setup();
  try {
    const a = hunkedChange("a.ts"), b = hunkedChange("b.ts");
    f.update([a, b]); f.drawer.open();
    f.drawer.handleInput("N");
    assert.match(stripVTControlCharacters(f.drawer.render(130)[2]!), /Hunk 3\/3 \(n\/N\) · a\.ts/);
    f.drawer.handleInput("j");
    assert.match(stripVTControlCharacters(f.drawer.render(130)[2]!), /Hunk 1\/3 \(n\/N\) · b\.ts/);
    f.drawer.handleInput("n");
    f.drawer.handleInput("k");
    f.update([a, b]);
    assert.match(stripVTControlCharacters(f.drawer.render(130)[2]!), /Hunk 3\/3 \(n\/N\) · a\.ts/);
    f.update([hunkedChange("a.ts", [0, 6], 20), b]);
    assert.match(stripVTControlCharacters(f.drawer.render(130)[2]!), /Hunk 1\/2 \(n\/N\) · a\.ts/);
    f.drawer.handleInput("N");
    assert.match(stripVTControlCharacters(f.drawer.render(130)[2]!), /Hunk 2\/2 \(n\/N\) · a\.ts/);
    f.update([b]);
    assert.match(stripVTControlCharacters(f.drawer.render(130)[2]!), /Hunk 2\/3 \(n\/N\) · b\.ts/);
    f.update([b, a]); f.drawer.handleInput("k"); // Tree order stays a.ts, b.ts, regardless of snapshot order.
    assert.match(stripVTControlCharacters(f.drawer.render(130)[2]!), /Hunk 1\/3 \(n\/N\) · a\.ts/);
  } finally { f.tui.stop(); }
});

test("single-hunk cycling stays on that hunk and non-text previews have no counter", () => {
  const f = setup();
  try {
    f.update([change()]); f.drawer.open();
    for (const key of ["n", "N", "n"]) {
      f.drawer.handleInput(key);
      assert.match(stripVTControlCharacters(f.drawer.render(130)[2]!), /Hunk 1\/1/);
      assert.equal(f.drawer.offset, 0);
    }
    for (const kind of ["binary", "missing"] as const) {
      const item = makeChange("empty-or-binary", "work", "new", { kind: "missing", key: "missing", mode: "000000" },
        { kind, key: "new", mode: "100644" });
      f.update([item]);
      for (const key of ["n", "N"]) {
        f.drawer.handleInput(key);
        assert.doesNotMatch(stripVTControlCharacters(f.drawer.render(130)[2]!), /Hunk/);
        assert.equal(f.drawer.offset, 0);
      }
    }
  } finally { f.tui.stop(); }
});

test("overlay stays at row zero without moving the prompt or resizing the transcript", () => {
  const f = setup();
  try {
    assert.ok(f.tui instanceof TuiAltScreen);
    f.update([]);
    const before = f.tui.viewportTop;
    f.update([change()]);
    assert.match(stripVTControlCharacters(f.tui.getScreenLines()[1]!), /1 file changed/);
    assert.equal(f.tui.viewportTop, before);
    assert.equal(f.owner.render(130).length, 0);
    for (const [width, rows] of [[130, 40], [60, 24], [30, 8]]) {
      f.terminal.columns = width!; f.terminal.rows = rows!;
      f.terminal.resize(); f.tui.renderNow();
      const lines: string[] = f.tui.getScreenLines().map(stripVTControlCharacters);
      assert.match(lines[rows! >= 6 ? 1 : 0]!, /1 file changed/);
      assert.equal(lines.findIndex((line) => line.includes("> original prompt")), rows! - 1);
      assert.equal(lines.filter((line) => line.includes("1 file changed")).length, 1);
      assert.ok(lines.every((line) => visibleWidth(line) <= width!));
    }
  } finally { f.owner.dispose(); f.tui.stop(); }
});

test("native transcript scrolling survives focused overlay and wheel outside it", () => {
  const f = setup();
  try {
    assert.ok(f.tui instanceof TuiAltScreen);
    f.update([change()]); f.drawer.open(); f.tui.renderNow();
    const bottom = f.tui.viewportTop;
    f.terminal.input("\x1b[5~"); // Page Up
    assert.ok(f.tui.viewportTop < bottom);
    assert.equal(f.drawer.expanded, true);
    assert.equal(f.tui.getFocusedComponent(), f.owner);
    f.terminal.input("\x1b[6~"); // Page Down
    assert.equal(f.tui.viewportTop, bottom);
    f.terminal.input("\x1b[H"); // Home
    assert.equal(f.tui.viewportTop, 0);
    f.terminal.input("\x1b[F"); // End
    assert.equal(f.tui.viewportTop, bottom);
    const outsideRow = f.drawer.render(130).length + 2;
    f.terminal.input(`\x1b[<64;100;${outsideRow}M`); // Wheel over exposed transcript, not the resized panel.
    assert.ok(f.tui.viewportTop < bottom);
    assert.equal(f.drawer.offset, 0);
    assert.equal(f.drawer.expanded, true);
    assert.deepEqual(f.typed, []);
    f.owner.dispose(); f.owner.dispose();
    assert.equal(f.tui.hasOverlay(), false);
    assert.equal(f.tui.getFocusedComponent(), f.editor);
    f.tui.renderNow();
    assert.ok(!f.tui.getScreenLines().some((line) => line.includes("1 file changed")));
  } finally { f.owner.dispose(); f.tui.stop(); }
});

test("transcript search opens above the drawer and returns its navigation focus", () => {
  const f = setup();
  try {
    f.update([change("a.ts"), change("b.ts")]); f.drawer.open(); f.tui.renderNow();
    f.terminal.input("\x1b[102;6u"); // Ctrl+Shift+F (Kitty)
    assert.notEqual(f.tui.getFocusedComponent(), f.owner);
    f.terminal.input("Conversation");
    f.terminal.input("\x1b");
    assert.equal(f.tui.getFocusedComponent(), f.owner);
    f.terminal.input("j");
    assert.equal(f.drawer.selection?.path, "b.ts");
    assert.deepEqual(f.typed, []);
  } finally { f.owner.dispose(); f.tui.stop(); }
});

for (const mode of ["fullscreen", "regular"] as const)
test(`height stays fixed through hunk navigation and content updates in ${mode}`, () => {
  const f = setup(mode);
  try {
    const item = hunkedChange("adaptive.ts", [0, 10, 35, 42], 60);
    f.update([item]); f.drawer.collapse(); f.tui.renderNow();
    f.terminal.input("\t");
    assert.equal(f.tui.getFocusedComponent(), f.owner, "focus changes before the next render");
    const check = (hunk: number) => {
      f.tui.renderNow();
      const lines = f.drawer.render(130).map(stripVTControlCharacters);
      const start = item.hunks[hunk]!;
      assert.equal(lines.length, 20);
      assert.match(lines[2]!, new RegExp(`Hunk ${hunk + 1}/4`));
      assert.ok(f.drawer.offset <= start && start < f.drawer.offset + 16, "navigation reveals the hunk heading");
      assert.ok(lines.some(line => line.includes(`@@ hunk ${hunk + 1} @@`)));
    };
    check(0);
    f.terminal.input("n"); check(1);
    f.terminal.input("n"); check(2);
    f.terminal.input("n"); check(3);
    f.terminal.input("n"); check(0);
    f.terminal.input("N"); check(3);
    f.update([change("single.ts", 13)]);
    assert.equal(f.drawer.render(130).length, 20, "a larger unified diff does not grow the drawer");
    assert.ok(!f.drawer.render(130).some(line => stripVTControlCharacters(line).includes("new line 12")));
    f.drawer.handleMouse({ type: "wheel", button: "none", x: 100, y: 3, screenX: 100, screenY: 3,
      width: 130, height: 20, shift: false, alt: false, ctrl: false, wheelDelta: 100 });
    assert.ok(f.drawer.render(130).some(line => stripVTControlCharacters(line).includes("new line 12")), "remaining code is scrollable");
    assert.equal(f.drawer.render(130).length, 20);
    f.update([{ ...change("single.ts", 13), limited: true }]);
    assert.equal(f.drawer.render(130).length, 20, "limited notice uses space inside the fixed height");
    assert.match(stripVTControlCharacters(f.drawer.render(130).at(-2)!), /limited preview/);
    f.update([change("single.ts", 1)]);
    assert.equal(f.drawer.render(130).length, 20, "smaller content does not shrink the drawer");
    assert.equal(f.drawer.render(60).length, 20, "narrow layout uses the same height");
  } finally { f.owner.dispose(); f.tui.stop(); }
});

for (const mode of ["fullscreen", "regular"] as const)
test(`hunk navigation anchors and clamps within the fixed viewport in ${mode}`, () => {
  const f = setup(mode);
  try {
    f.update([hunkedChange("clamp.ts", [0, 30, 40], 50)]);
    f.drawer.open();
    assert.equal(f.drawer.render(130).length, 20, "oversized first hunk uses the normal fixed height");
    f.terminal.input("n"); f.tui.renderNow();
    assert.equal(f.drawer.render(130).length, 20);
    assert.equal(f.drawer.offset, 30, "navigation starts at the next hunk");
    f.terminal.input("n"); f.tui.renderNow();
    assert.equal(f.drawer.offset, 34, "short final hunk can share the viewport with preceding context");
    assert.match(stripVTControlCharacters(f.drawer.render(130)[2]!), /Hunk 3\/3/);
    f.terminal.input("N"); f.tui.renderNow();
    assert.equal(f.drawer.offset, 30);
  } finally { f.owner.dispose(); f.tui.stop(); }
});

for (const mode of ["fullscreen", "regular"] as const)
test(`resizing and wrapped prompts always reserve the live input dock in ${mode}`, () => {
  const f = setup(mode);
  let extraLines = 0;
  f.editor.render = width => Array.from({ length: 2 + Math.ceil(300 / width) + extraLines }, (_, i) => `> prompt ${i}`);
  f.widgets.addChild({ render: () => ["other widget 1", "other widget 2"], invalidate() {} });
  f.footer.addChild({ render: () => ["footer 1", "footer 2"], invalidate() {} });
  // Match Pi's nested fixed input dock and flexible transcript, including shrink rules.
  if (f.tui instanceof TuiAltScreen) f.tui.setLayoutRoot(new VStack([
    { component: new ScrollView(f.document, { follow: "end", primary: true }), basis: 0, grow: 1, shrink: 1, minSize: 1 },
    { component: new VStack([
      { component: f.widgets, shrink: 1, minSize: 0 },
      { component: f.editor, shrink: 1, minSize: 3 },
      { component: f.footer, shrink: 1, minSize: 0 },
    ]), basis: "auto", grow: 0, shrink: 1, minSize: 1 },
  ]));
  try {
    f.update([hunkedChange("huge.ts", [0], 200)]);
    for (const [rows, width, extra] of [[40, 130, 0], [40, 60, 8], [24, 60, 9], [40, 130, 29], [80, 130, 0], [40, 130, 0]]) {
      f.terminal.rows = rows!; f.terminal.columns = width!; extraLines = extra!;
      f.drawer.open(); f.terminal.resize(); f.tui.renderNow();
      const panel = f.drawer.render(width!);
      const prompt = f.editor.render(width!);
      const tail = prompt.length + 4;
      assert.ok(panel.length + tail + 2 <= rows!, "all prompt, footer and following widget rows are protected");
      const screen = (f.tui instanceof TuiAltScreen ? f.tui.getScreenLines() : f.tui.render(width!).slice(-rows!))
        .map(stripVTControlCharacters);
      for (const line of [...prompt, "footer 1", "footer 2", "other widget 1", "other widget 2"]) {
        assert.ok(screen.some(row => row.includes(line)), `missing ${line} at ${width}x${rows}`);
      }
      if (extra === 29) {
        assert.equal(panel.length, 0, "hide rather than overlap a dock that fills the screen");
        assert.equal(f.tui.getFocusedComponent(), f.editor, "an invisible drawer cannot trap focus");
      } else if (rows === 80) assert.equal(panel.length, 40, "terminal resizing preserves the 50% height");
      else if (extra === 0) assert.equal(panel.length, 20);
    }
    // The enormous hunk is still scrollable at the cap, without changing dock visibility.
    const before = f.drawer.offset;
    f.drawer.handleMouse({ type: "wheel", button: "none", x: 100, y: 3, screenX: 100, screenY: 3,
      width: 130, height: 20, shift: false, alt: false, ctrl: false, wheelDelta: 4 });
    f.tui.renderNow();
    assert.equal(f.drawer.offset, before + 4);
    assert.equal(f.drawer.render(130).length, 20);
  } finally { f.owner.dispose(); f.tui.stop(); }
});

test("height measurement doesn't render the transcript and falls back safely when unmounted", () => {
  const f = setup();
  const renderDocument = f.document.render;
  try {
    f.update([hunkedChange("long.ts", [0], 100)]);
    f.document.render = () => { throw new Error("height measurement must not render conversation history"); };
    assert.equal(f.drawer.render(130).length, 20);
    const unmounted = new ChangesDrawer(f.tui, () => theme());
    try {
      unmounted.update({ changes: [hunkedChange("long.ts", [0], 100)], started: "" });
      assert.equal(unmounted.render(130).length, 20, "unknown placement cannot grow beyond the original ceiling");
    } finally { unmounted.dispose(); }
  } finally { f.document.render = renderDocument; f.owner.dispose(); f.tui.stop(); }
});

test("file switches keep a fixed height and terminal resizing keeps selection visible", () => {
  const f = setup();
  try {
    const files = Array.from({ length: 40 }, (_, i) => hunkedChange(`file${i}.ts`, [0], i === 25 ? 4 : 100));
    f.update(files); f.drawer.open();
    for (let i = 0; i < 25; i++) { f.terminal.input("j"); f.tui.renderNow(); }
    assert.equal(f.drawer.render(130).length, 20, "switching to a smaller file does not shrink the drawer");
    f.terminal.rows = 24; f.terminal.resize(); f.tui.renderNow();
    const lines = f.drawer.render(130).map(stripVTControlCharacters);
    assert.equal(lines.length, 12);
    assert.equal(f.drawer.selection?.path, "file25.ts");
    assert.ok(lines.slice(2, -1).some(line => line.split("│")[1]?.includes("file25.ts")));
  } finally { f.owner.dispose(); f.tui.stop(); }
});
