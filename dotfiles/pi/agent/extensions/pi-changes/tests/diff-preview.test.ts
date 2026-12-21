import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { stripVTControlCharacters as plain } from "node:util";
import { initTheme, type Theme } from "@earendil-works/pi-coding-agent";
import { backgroundAnsi, colorToOklch, colorToRgb, foregroundAnsi, oklchColor, parseColor, rgbColor, visibleWidth } from "@earendil-works/pi-tui";
import { DiffPreview, diffBackground, inlineChanges } from "../diff-preview.ts";
import { bodyBackgroundAnsi, bodyBackground } from "../background.ts";
import { drawerPalette } from "../palette.ts";
import type { Change, DiffRow } from "../git.ts";

// Span assertions need distinct rendered tints, not two colors rounded to fallback black.
const host = await import(new URL("./modes/interactive/theme/theme.js", import.meta.resolve("@earendil-works/pi-coding-agent")).href);
beforeEach(() => host.setTerminalColors({ background: { r: 19, g: 20, b: 25 } }));
afterEach(() => host.setTerminalColors({}));

function theme(light = false, mode: "truecolor" | "256color" = "truecolor"): Theme {
  const colors = {
    customMessageBg: light ? rgbColor(240, 238, 235) : rgbColor(26, 27, 32),
    selectedBg: light ? rgbColor(220, 218, 215) : rgbColor(35, 37, 43),
    warning: rgbColor(230, 190, 100),
    accent: rgbColor(150, 140, 230), text: rgbColor(200, 200, 200), muted: rgbColor(120, 120, 120), thinkingXhigh: rgbColor(200, 200, 200),
    mdListBullet: light ? rgbColor(135, 110, 20) : parseColor("#E6E7A3"),
    toolDiffAdded: rgbColor(80, 180, 120), toolDiffRemoved: rgbColor(210, 70, 100),
    toolDiffContext: light ? rgbColor(30, 30, 30) : rgbColor(230, 230, 230), dim: rgbColor(120, 120, 120),
  };
  return {
    colors, appearance: light ? "light" : "dark", getColorMode: () => mode,
    getBgAnsi: () => backgroundAnsi(colors.customMessageBg, mode),
    fg: (color: keyof typeof colors, value: string) => foregroundAnsi(colors[color], mode) + value + "\x1b[39m",
  } as unknown as Theme;
}
const change = (rows: DiffRow[], path = "code.ts", fingerprint = "v1"): Change => ({
  id: "work:" + path, path, fingerprint, rows, state: "unstaged", added: 1, removed: 1, hunks: [], limited: false,
});
const pair = (before = "const value = 10;", after = "const value = 20;"): DiffRow[] => [
  { kind: "removed", text: before, oldLine: 9 }, { kind: "added", text: after, newLine: 9 },
];
const rowTint = (t: Theme, added: boolean) => backgroundAnsi(diffBackground(t, added ? "added" : "removed"), t.getColorMode());
const emphasis = (t: Theme, added: boolean) => backgroundAnsi(diffBackground(t, added ? "added" : "removed", true), t.getColorMode());

test("missing terminal reports preserve text and native background even if dark tints round to the same color", () => {
  host.setTerminalColors({});
  const t = theme();
  const preview = new DiffPreview((text) => [text]);
  preview.prepare(change(pair()), t);
  assert.equal(bodyBackgroundAnsi(t), "\x1b[49m");
  for (const [index, added] of [[0, false], [1, true]] as const) {
    const row = preview.renderRow(index, 50);
    assert.equal(plain(row).trimEnd(), ` 9 ▌ const value = ${added ? 20 : 10};`);
    assert.ok(row.startsWith(rowTint(t, added)));
    assert.ok(row.endsWith(bodyBackgroundAnsi(t)));
    assert.equal(visibleWidth(row), 50);
  }
});

test("purple panels retain semantic red/green hues with balanced perceptual tint intensity", () => {
  // Regression palette: nox-oscura's purple compaction panel and semantic accents.
  const t = { ...theme(), colors: { ...theme().colors,
    customMessageBg: parseColor("#241B2D"), toolDiffAdded: parseColor("#4EBE96"), toolDiffRemoved: parseColor("#D84F68"),
  } } as Theme;
  const base = colorToOklch(t.colors.customMessageBg);
  for (const strong of [false, true]) {
    const added = colorToOklch(diffBackground(t, "added", strong, t.colors.customMessageBg));
    const removed = colorToOklch(diffBackground(t, "removed", strong, t.colors.customMessageBg));
    assert.equal(added.h, colorToOklch(t.colors.toolDiffAdded).h);
    assert.equal(removed.h, colorToOklch(t.colors.toolDiffRemoved).h);
    assert.equal(added.l, removed.l);
    assert.equal(added.c, removed.c);
    assert.ok(Math.abs(added.l - base.l - (strong ? 0.045 : 0.02)) < 1e-10);
    assert.equal(added.c, strong ? 0.035 : 0.015);
    // Validate the actual gamut-mapped colors, not just their requested coordinates.
    for (const kind of ["added", "removed"] as const) {
      const { r, g, b } = colorToRgb(diffBackground(t, kind, strong, t.colors.customMessageBg));
      const actual = colorToOklch(rgbColor(r, g, b));
      const expected = colorToOklch(t.colors[kind === "added" ? "toolDiffAdded" : "toolDiffRemoved"]);
      // At this low chroma, a one-byte RGB step can shift hue by several degrees.
      assert.ok(Math.abs(actual.h - expected.h) < 6);
    }
  }
});

test("tint lightness follows dark/light themes without oversaturating muted or neutral accents", () => {
  for (const light of [false, true]) {
    const colors = { ...theme(light).colors };
    const t = { ...theme(light), colors } as Theme;
    const base = colorToOklch(bodyBackground(t));
    const row = colorToOklch(diffBackground(t, "added"));
    const word = colorToOklch(diffBackground(t, "added", true));
    assert.ok(light ? word.l < row.l && row.l < base.l : word.l > row.l && row.l > base.l);
    colors.toolDiffAdded = oklchColor(0.7, 0.01, 150);
    assert.equal(colorToOklch(diffBackground(t, "added")).c, 0.01);
    colors.toolDiffAdded = oklchColor(0.7, 0, 0);
    assert.equal(colorToOklch(diffBackground(t, "added", true)).c, 0);
    for (const panel of ["#000000", "#ffffff"]) {
      const rgb = colorToRgb(diffBackground(t, "added", true, parseColor(panel)));
      assert.ok(Object.values(rgb).every((channel) => Number.isFinite(channel) && channel >= 0 && channel <= 255));
    }
  }
});

test("word spans isolate replacements, whitespace, insertions and whole Unicode graphemes", () => {
  assert.deepEqual(inlineChanges("const value = 10;", "const value = 20;"), {
    removed: [{ start: 14, end: 16 }], added: [{ start: 14, end: 16 }],
  });
  assert.deepEqual(inlineChanges("let x;", "let big x;"), { removed: [], added: [{ start: 4, end: 8 }] });
  assert.deepEqual(inlineChanges("a b", "a  b"), { removed: [{ start: 1, end: 2 }], added: [{ start: 1, end: 3 }] });
  assert.deepEqual(inlineChanges("é", "è"), { removed: [{ start: 0, end: 1 }], added: [{ start: 0, end: 1 }] });
  assert.deepEqual(inlineChanges("界", "語"), { removed: [{ start: 0, end: 2 }], added: [{ start: 0, end: 2 }] });
  assert.deepEqual(inlineChanges("same", "same"), { removed: [], added: [] });
  assert.deepEqual(inlineChanges("a".repeat(701), "b"), { removed: [], added: [] });
});

test("syntax-colored rows have subtle full-width tints and stronger changed-word emphasis", () => {
  const t = theme();
  const preview = new DiffPreview((text) => [text.replace("const", "\x1b[34mconst\x1b[39m")]);
  preview.prepare(change(pair()), t);
  for (const [index, added] of [[0, false], [1, true]] as const) {
    const row = preview.renderRow(index, 50);
    assert.match(plain(row), /^ 9 ▌ const value = [12]0;/);
    assert.ok(row.includes(drawerPalette(t).syntax("\x1b[34mconst")), "syntax hue is retained with adjusted contrast");
    assert.ok(row.startsWith(rowTint(t, added) + foregroundAnsi(drawerPalette(t).color(added ? "toolDiffAdded" : "toolDiffRemoved"), "truecolor")));
    assert.ok(row.indexOf(emphasis(t, added)) > row.indexOf("const"), "stronger tint only on changed words");
    const span = row.split(emphasis(t, added))[1]!.split(rowTint(t, added))[0]!;
    assert.equal(plain(span), added ? "20" : "10");
    assert.equal(visibleWidth(row), 50);
  }
});

test("pure changes, context, hunk boundaries and notes do not invent replacement pairs", () => {
  const t = theme();
  const rows: DiffRow[] = [
    { kind: "removed", text: "old", oldLine: 10000 },
    { kind: "hunk", text: "@@ next @@" },
    { kind: "added", text: "new", newLine: 99999 },
    { kind: "context", text: "same", oldLine: 10001, newLine: 10002 },
    { kind: "note", text: "Binary file changed" },
  ];
  const preview = new DiffPreview((text) => [text]);
  preview.prepare(change(rows), t);
  assert.match(plain(preview.renderRow(0, 50)), /^10000 ▌ old/);
  assert.match(plain(preview.renderRow(2, 50)), /^99999 ▌ new/);
  assert.match(plain(preview.renderRow(3, 50)), /^10002 │ same/);
  assert.equal(plain(preview.renderRow(4, 50)).trim(), "Binary file changed");
  for (let i = 0; i < rows.length; i++) {
    assert.ok(!preview.renderRow(i, 50).includes(emphasis(t, true)));
    assert.ok(!preview.renderRow(i, 50).includes(emphasis(t, false)));
  }
});

test("row tints cover padding and empty changes, survive resets, and never bleed into context", () => {
  const t = theme();
  const base = bodyBackgroundAnsi(t);
  const preview = new DiffPreview((text) => [text + "\x1b[0m\x1b[49m"]);
  preview.prepare(change([
    { kind: "removed", text: "old", oldLine: 1 },
    { kind: "context", text: "same", oldLine: 2, newLine: 1 },
    { kind: "added", text: "", newLine: 2 },
  ]), t);
  for (const [index, added] of [[0, false], [2, true]] as const) {
    const output = preview.renderRow(index, 30);
    const tint = rowTint(t, added);
    assert.ok(output.startsWith(tint));
    assert.ok(output.endsWith(" ".repeat(index === 0 ? 22 : 25) + base), "padding stays tinted until the panel restore");
    for (const reset of ["\x1b[0m", "\x1b[49m"]) {
      assert.ok(output.slice(0, -base.length).split(reset).slice(1).every((part) => part.startsWith(tint)));
    }
    assert.equal(visibleWidth(output), 30);
  }
  const context = preview.renderRow(1, 30);
  // Very dark colors can quantize identically; context must use only its own surface.
  assert.ok(context.startsWith(base) && context.endsWith(base));
  assert.ok((context.match(/\x1b\[48;[0-9;]*m/g) ?? []).every((background) => background === base));
  const cropped = preview.renderRow(0, 30, 100);
  assert.ok(cropped.startsWith(rowTint(t, false)));
  assert.ok(cropped.endsWith(" ".repeat(25) + base));
});

test("unbalanced replacement runs emphasize only paired rows", () => {
  const t = theme();
  const preview = new DiffPreview((text) => [text]);
  preview.prepare(change([
    { kind: "removed", text: "old", oldLine: 1 },
    { kind: "removed", text: "extra", oldLine: 2 },
    { kind: "added", text: "new", newLine: 1 },
  ]), t);
  assert.ok(preview.renderRow(0, 30).includes(emphasis(t, false)));
  assert.ok(!preview.renderRow(1, 30).includes(emphasis(t, false)));
  assert.ok(preview.renderRow(2, 30).includes(emphasis(t, true)));
});

test("width, horizontal cropping and background restoration remain safe inside highlighted words", () => {
  const t = theme();
  const preview = new DiffPreview((text) => [text]);
  preview.prepare(change(pair("const value = '界👩‍💻é';", "const value = '語👨‍💻è';")), t);
  for (const width of [0, 1, 4, 8, 20, 40, 100]) {
    for (const offset of [0, 1, 12, 14, 15, 17, 30]) {
      const row = preview.renderRow(1, width, offset);
      assert.equal(visibleWidth(row), width);
      assert.ok(!plain(row).includes("\x1b"));
    }
  }
  preview.prepare(change(pair(), "code.ts", "v2"), t);
  const cropped = preview.renderRow(1, 6, 14); // One content column, inside the changed number.
  assert.equal(plain(cropped), " 9 ▌ 2");
  assert.ok(cropped.lastIndexOf(bodyBackgroundAnsi(t)) > cropped.lastIndexOf(emphasis(t, true)));
  assert.equal(plain(preview.renderRow(1, 12, 12)), " 9 ▌ = 20;  ");
});

test("highlighting is lazy and cached; changes, themes and invalidate discard styled output", () => {
  let calls = 0;
  const preview = new DiffPreview((text) => { calls++; return [text]; });
  const c = change(pair());
  const dark = theme();
  preview.prepare(c, dark);
  assert.equal(calls, 0);
  const before = preview.renderRow(1, 40);
  preview.renderRow(1, 20, 3);
  preview.prepare({ ...c }, dark);
  preview.renderRow(1, 40);
  assert.equal(calls, 1);
  preview.prepare(c, theme(true));
  const light = preview.renderRow(1, 40);
  assert.notEqual(light, before);
  assert.equal(calls, 2);
  preview.invalidate();
  preview.prepare(c, dark);
  preview.renderRow(1, 40);
  assert.equal(calls, 3);
  preview.prepare(change(pair("let x = 1;", "let x = 2;"), "code.ts", "v2"), dark);
  assert.ok(plain(preview.renderRow(1, 40)).includes("let x = 2;"));
  assert.equal(calls, 4);
});

test("theme-derived row tints and inline emphasis support dark, light and 256-color output", () => {
  for (const light of [false, true]) for (const mode of ["truecolor", "256color"] as const) {
    const t = theme(light, mode);
    const preview = new DiffPreview((text) => [text]);
    preview.prepare(change(pair()), t);
    assert.ok(preview.renderRow(1, 50).startsWith(rowTint(t, true)));
    assert.ok(preview.renderRow(0, 50).startsWith(rowTint(t, false)));
    assert.ok(preview.renderRow(1, 50).includes(emphasis(t, true)));
    assert.ok(preview.renderRow(0, 50).includes(emphasis(t, false)));
    if (mode === "256color") assert.ok(!preview.renderRow(1, 50).includes("\x1b[48;2;"));
  }
});

test("sanitize before highlighting; unknown languages, long lines and highlighter failures fall back safely", () => {
  const t = theme();
  const preview = new DiffPreview((text) => {
    assert.ok(!text.includes("\x1b") && !text.includes("\t") && !text.includes("\u202e"));
    throw new Error("grammar unavailable");
  });
  preview.prepare(change(pair("bad\x1b[2J\told", "bad\x1b]52;c;payload\x07\u202enew")), t);
  const output = preview.renderRow(1, 100);
  assert.ok(plain(output).includes("�]52;c;payload��new"));
  assert.ok(!output.includes("\x1b]52"));
  let calls = 0;
  const skipped = new DiffPreview((text) => { calls++; return [text]; });
  skipped.prepare(change(pair(), "unknown.no-such-language"), t);
  assert.ok(plain(skipped.renderRow(1, 50)).includes("const value = 20;"));
  skipped.prepare(change(pair("a".repeat(4001), "b".repeat(4001))), t);
  assert.equal(visibleWidth(skipped.renderRow(1, 50)), 50);
  assert.equal(calls, 0);
});

test("Pi's actual syntax highlighter colors TypeScript without losing source text", () => {
  initTheme("dark", false);
  const preview = new DiffPreview();
  const t = theme();
  const text = 'const answer = "yes";';
  preview.prepare(change([{ kind: "added", text, newLine: 1 }]), t);
  const output = preview.renderRow(0, 50);
  assert.equal(plain(output).trimEnd(), ` 1 ▌ ${text}`);
  // The gutter and default code color alone would produce two foreground opens.
  assert.ok((output.match(/\x1b\[(?:38;|3[0-7]m)/g) ?? []).length > 2);
});


function tintedText(line: string, tint: string): string {
  return line.split(tint).slice(1).map((part) => plain(part.split(/\x1b\[(?:48;[\d;]+|49|0)?m/)[0]!)).join("");
}

test("recent edits change only the gutter, retaining all semantic backgrounds and syntax", () => {
  for (const light of [false, true]) for (const mode of ["truecolor", "256color"] as const) {
    const t = theme(light, mode);
    const rows: DiffRow[] = [
      { kind: "hunk", text: "@@ mixed old and new @@" },
      ...pair("const value = 10;", "const value = 21;"),
      { kind: "context", text: "context", newLine: 10 }, ...pair(),
    ];
    const item = { ...change(rows), hunks: [0], recent: { hunks: [0], rows: [
      { index: 1, spans: [{ start: 15, end: 16 }] }, { index: 2, spans: [{ start: 15, end: 16 }] },
    ] } };
    const highlight = (text: string) => [text.replace("const", "\x1b[34mconst\x1b[39m")];
    const preview = new DiffPreview(highlight), ordinary = new DiffPreview(highlight);
    preview.prepare(item, t);
    ordinary.prepare({ ...item, recent: undefined }, t);
    for (const index of [0, 3, 4, 5]) {
      assert.equal(preview.renderRow(index, 50), ordinary.renderRow(index, 50), "older rows and headings remain unchanged");
    }
    for (const [index, added] of [[1, false], [2, true]] as const) {
      const row = preview.renderRow(index, 50);
      const color = added ? "toolDiffAdded" : "toolDiffRemoved";
      assert.equal(row, ordinary.renderRow(index, 50).replace(drawerPalette(t).fg(color, "▌ "), drawerPalette(t).fg("mdListBullet", "▌ ")));
      assert.ok(row.startsWith(rowTint(t, added)));
      // Indexed palettes may quantize the row and word backgrounds to the same color.
      if (mode === "truecolor") assert.equal(tintedText(row, emphasis(t, added)), added ? "21" : "10");
      assert.ok(row.includes(drawerPalette(t).syntax("\x1b[34mconst")), "syntax hue survives with surface-aware contrast");
      for (const width of [1, 5, 10, 22, 50]) for (const horizontal of [0, 10, 15, 16, 100]) {
        const cropped = preview.renderRow(index, width, horizontal);
        const baseline = ordinary.renderRow(index, width, horizontal);
        assert.equal(visibleWidth(cropped), width);
        assert.equal(plain(cropped), plain(baseline));
        const backgrounds = (line: string) => line.match(/\x1b\[(?:48;[\d;]+|49|0)?m/g) ?? [];
        assert.deepEqual(backgrounds(cropped), backgrounds(baseline), "recency adds no background at any width/offset");
      }
    }
    preview.prepare({ ...item, recent: undefined }, t);
    assert.equal(preview.renderRow(2, 50), ordinary.renderRow(2, 50), "a new prompt clears the gold gutter on identical content");
  }
});


test("recent edits preserve whole semantic word emphasis; theme changes update the gutter", () => {
  const t = theme(), preview = new DiffPreview((text) => [text]);
  const item = { ...change(pair("const value = 100;", "const value = 123;")), recent: { hunks: [], rows: [
    { index: 1, spans: [{ start: 15, end: 16 }] },
  ] } };
  preview.prepare(item, t);
  const row = preview.renderRow(1, 50);
  assert.equal(tintedText(row, emphasis(t, true)), "123", "recency never overrides ordinary word emphasis");
  assert.ok(row.includes(drawerPalette(t).fg("mdListBullet", "▌ ")));
  const changedTheme = { ...t, colors: { ...t.colors, mdListBullet: rgbColor(150, 130, 230) } } as Theme;
  changedTheme.fg = (color, value) => foregroundAnsi(changedTheme.colors[color], changedTheme.getColorMode()) + value + "\x1b[39m";
  preview.prepare(item, changedTheme);
  const next = preview.renderRow(1, 50);
  assert.equal(next, row.replace(drawerPalette(t).fg("mdListBullet", "▌ "), drawerPalette(changedTheme).fg("mdListBullet", "▌ ")));
  assert.notEqual(next, row);
});

test("recent Unicode edits and deletion gaps color only their gutters", () => {
  const t = theme(), preview = new DiffPreview((text) => [text + "\x1b[0m"]);
  const ordinary = new DiffPreview((text) => [text + "\x1b[0m"]);
  const text = "\t👨‍💻è\x1b";
  const rows: DiffRow[] = [{ kind: "added", text, newLine: 1 }, { kind: "context", text: "gap", newLine: 2 }];
  ordinary.prepare(change(rows), t);
  preview.prepare({ ...change(rows), recent: { hunks: [], rows: [
    { index: 0, spans: [{ start: 1, end: 3 }, { start: text.indexOf("̀"), end: text.indexOf("̀") + 1 },
      { start: text.length - 1, end: text.length }] },
    { index: 1, spans: [] },
  ] } }, t);
  for (const [index, color, marker] of [[0, "toolDiffAdded", "▌ "], [1, "dim", "│ "]] as const) {
    const output = preview.renderRow(index, 40);
    assert.equal(output, ordinary.renderRow(index, 40).replace(drawerPalette(t).fg(color, marker), drawerPalette(t).fg("mdListBullet", marker)));
    assert.equal(visibleWidth(output), 40);
  }
  assert.equal(plain(preview.renderRow(0, 40)).trimEnd(), " 1 ▌   👨‍💻è�");
  assert.equal(plain(preview.renderRow(1, 40)).trimEnd(), " 2 │ gap");
});
