import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

// Compiled Pi resolves its own embedded packages, independently of the npm test host.
test("compiled Pi tracks recency, renders gutter cues, routes focus and selects preview text", { skip: !process.env.PI_TEST_BINARY }, async (t) => {
  const base = await mkdtemp(join(tmpdir(), "pi-changes-runtime-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = join(base, "repo"); await mkdir(root);
  const git = (...args: string[]) => execFileSync("git", ["-C", root, ...args], { stdio: "ignore" });
  git("init", "-b", "main"); git("config", "user.name", "Test"); git("config", "user.email", "test@example.invalid");
  const original = Array.from({ length: 60 }, (_, i) => `line ${i + 1}\n`);
  await writeFile(join(root, "file.ts"), original.join("")); git("add", "."); git("commit", "-qm", "initial");
  const report = join(base, "report.json"), extension = join(base, "check.ts");
  const path = (name: string) => JSON.stringify(fileURLToPath(new URL(`../${name}.ts`, import.meta.url)));
  await writeFile(extension, `
import { writeFile } from "node:fs/promises";
import { initTheme } from "@earendil-works/pi-coding-agent";
import { visibleWidth, TuiMainScreen, TuiAltScreen } from "@earendil-works/pi-tui";
import { stripVTControlCharacters } from "node:util";
import { GitChanges, makeChange } from ${path("git")};
import { ChangesDrawer } from ${path("view")};
import { ChangesOverlay } from ${path("overlay")};
import { DiffPreview } from ${path("diff-preview")};
import { drawerPalette } from ${path("palette")};
export default function (pi) {
  pi.on("session_start", async (_event, ctx) => {
  let tracker, tui, drawer, owner;
  try {
    initTheme("dark");
    const theme = ctx.ui.theme;
    const terminal = { rows: 40, columns: 130, kittyProtocolActive: false, input: (_data) => {},
      start(input) { this.input = input; }, stop() {}, async drainInput() {}, write() {},
      moveBy() {}, hideCursor() {}, showCursor() {}, clearLine() {}, clearFromCursor() {},
      clearScreen() {}, setTitle() {}, setProgress() {} };
    tui = new TuiMainScreen(terminal);
    const typed = [];
    const editor = { render: () => ["> prompt"], invalidate() {}, getText: () => "",
      isShowingAutocomplete: () => false, handleInput: data => typed.push(data) };
    drawer = new ChangesDrawer(tui, () => theme);
    tracker = await GitChanges.open(${JSON.stringify(root)}, "smoke", ${JSON.stringify(join(base, "cache"))});
    const previous = ${JSON.stringify(original)};
    previous[9] = "earlier edit\\n";
    await writeFile(${JSON.stringify(join(root, "file.ts"))}, previous.join(""));
    await tracker.refresh("prompt");
    previous[45] = "line X6\\n";
    await writeFile(${JSON.stringify(join(root, "file.ts"))}, previous.join(""));
    const snapshot = await tracker.refresh();
    drawer.update(snapshot);
    const lines = drawer.render(130);
    const file = snapshot.changes.find(c => c.path === "file.ts");
    const hunks = file.recent.hunks;
    const marked = file.recent.rows.map(({ index, spans }) => spans.map(s => file.rows[index].text.slice(s.start, s.end)).join(""));
    const preview = new DiffPreview(); preview.prepare(file, theme);
    const ordinary = new DiffPreview(); ordinary.prepare({ ...file, recent: undefined }, theme);
    const gutters = file.rows.map((_row, i) => preview.renderRow(i, 80).includes(drawerPalette(theme).fg("mdListBullet", "▌ ")));
    const backgrounds = line => line.match(/\\x1b\\[(?:48;[\\d;]+|49|0)?m/g) ?? [];
    const unchangedBackgrounds = file.rows.every((_row, i) =>
      JSON.stringify(backgrounds(preview.renderRow(i, 80))) === JSON.stringify(backgrounds(ordinary.renderRow(i, 80))));
    const reset = await tracker.refresh("next prompt");
    drawer.update(reset);
    const resetLines = drawer.render(130);
    tui.addChild(drawer); tui.addChild(editor); tui.setFocus(editor); tui.start(); tui.renderNow();
    terminal.input("\\t"); tui.renderNow();
    const collapsed = !drawer.expanded;
    const hint = drawer.render(130).some(line => line.includes("(tab to open) [auto open on]"));
    terminal.input("\\t"); tui.renderNow();
    const reopened = drawer.expanded && tui.getFocusedComponent() === drawer;
    terminal.input("q");
    const typingOpen = drawer.expanded;
    const editorFocused = tui.getFocusedComponent() === editor;
    const version = word => ({ kind: "text", key: word, mode: "100644",
      text: Array.from({ length: 25 }, (_, i) => word + i + "\\n").join("") });
    terminal.rows = 80;
    drawer.update({ changes: [makeChange("large.ts", "work", "unstaged", version("old"), version("new"))], started: "" });
    tui.renderNow();
    const heights = [drawer.render(130).length];
    editor.render = () => Array.from({ length: 52 }, (_, i) => "> prompt " + i);
    tui.renderNow(); heights.push(drawer.render(130).length);
    drawer.dispose(); terminal.input("\\t"); tui.stop();
    terminal.rows = 40;
    editor.render = () => ["> prompt"];
    const copied = [];
    tui = new TuiAltScreen(terminal, false, undefined, { copySelection: async text => { copied.push(text); return true; } });
    drawer = new ChangesDrawer(tui, () => theme);
    owner = new ChangesOverlay(tui, drawer);
    tui.addChild(owner); tui.addChild(editor); tui.setFocus(editor); tui.start();
    drawer.update({ changes: [makeChange("large.ts", "work", "unstaged", version("old"), version("new"))], started: "" });
    tui.renderNow();
    const screen = tui.getScreenLines().map(stripVTControlCharacters);
    const y = screen.findIndex(line => line.includes("old0")), x = screen[y].indexOf("old0");
    const mouse = (button, col, release = false) => {
      terminal.input("\\x1b[<" + button + ";" + (col + 1) + ";" + (y + 1) + (release ? "m" : "M"));
      tui.renderNow();
    };
    mouse(0, x); mouse(32, x + 3);
    const selection = { active: tui.hasActiveSelection(), highlighted: tui.getScreenLines()[y].includes("\\x1b[7m"),
      editorFocused: tui.getFocusedComponent() === editor, copied };
    mouse(0, x + 3, true);
    for (let i = 0; i < 2; i++) { mouse(0, x + 1); mouse(0, x + 1, true); }
    await writeFile(${JSON.stringify(report)}, JSON.stringify({ hunks, lines, marked, gutters, unchangedBackgrounds, heights, selection,
      keyboard: { collapsed, hint, reopened, typingOpen, editorFocused, typed },
      widths: lines.map(visibleWidth), reset: resetLines }));
  } catch (error) {
    await writeFile(${JSON.stringify(report)}, JSON.stringify({ error: String(error.stack ?? error) }));
  } finally { owner?.dispose(); drawer?.dispose(); tui?.stop(); tracker?.dispose(); }
  });
}
`);
  const output = execFileSync(process.env.PI_TEST_BINARY!, ["--mode", "rpc", "--no-session", "--no-extensions", "-e", extension], {
    cwd: root, input: "", encoding: "utf8", timeout: 30000,
    env: { ...process.env, PI_CODING_AGENT_DIR: join(base, "agent") },
  });
  const result = JSON.parse(await readFile(report, "utf8").catch((error) => { throw new Error(`${error}\n${output}`); }));
  assert.equal(result.error, undefined);
  assert.deepEqual(result.hunks, [1]);
  assert.deepEqual(result.marked, ["4", "X"]);
  assert.equal(result.gutters.filter(Boolean).length, 2, "only the two edited source rows get gold gutter bars");
  assert.equal(result.unchangedBackgrounds, true, "recency never changes code backgrounds");
  assert.ok(result.lines.some((line: string) => line.includes("since your message")));
  assert.ok(result.widths.every((width: number) => width === 130));
  assert.ok(result.reset.every((line: string) => !line.includes("since your message")));
  assert.deepEqual(result.heights, [40, 26], "compiled runtime keeps half-screen height but still protects a multiline prompt");
  assert.deepEqual(result.selection, { active: true, highlighted: true, editorFocused: true, copied: ["old0", "old0"] },
    "compiled runtime highlights and copies preview drags and double-clicks via the host clipboard callback");
  assert.deepEqual(result.keyboard, { collapsed: true, hint: true, reopened: true, typingOpen: true,
    editorFocused: true, typed: ["q", "\t"] });
});
