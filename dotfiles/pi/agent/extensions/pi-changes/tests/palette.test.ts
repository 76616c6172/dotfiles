import assert from "node:assert/strict";
import { test } from "node:test";
import { stripVTControlCharacters } from "node:util";
import type { Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import { colorToHex, colorToOklch, foregroundAnsi, indexedColor, oklchColor, parseColor, rgbColor, type TerminalColorMode } from "@earendil-works/pi-tui";
import { bodyBackground, diffBackground } from "../background.ts";
import { contrastRatio, drawerPalette, renderedColor } from "../palette.ts";

const host = await import(new URL("./modes/interactive/theme/theme.js", import.meta.resolve("@earendil-works/pi-coding-agent")).href);
const tokens: ThemeColor[] = ["text", "dim", "muted", "accent", "mdListBullet", "toolDiffAdded", "toolDiffRemoved", "toolDiffContext",
  "syntaxComment", "syntaxKeyword", "syntaxFunction", "syntaxVariable", "syntaxString", "syntaxNumber", "syntaxType", "syntaxOperator", "syntaxPunctuation"];

function theme(name: "dark" | "light", mode: TerminalColorMode = "truecolor"): Theme {
  const original = host.getThemeByName(name) as Theme;
  return { colors: { ...original.colors }, appearance: name, getColorMode: () => mode,
    bold: (text: string) => `\x1b[1m${text}\x1b[22m` } as Theme;
}

for (const name of ["dark", "light"] as const) for (const mode of ["truecolor", "256color"] as const) {
  test(`${name}/${mode}: text stays readable on the body, selection, rows and word highlights`, () => {
    try {
      host.setTerminalColors({ background: name === "dark" ? { r: 19, g: 20, b: 25 } : { r: 240, g: 238, b: 235 } });
      const source = theme(name, mode);
      const before = JSON.stringify(source.colors);
      const palette = drawerPalette(source);
      assert.equal(palette.body, bodyBackground(source), "Pi's background stays unchanged");
      assert.equal(palette.surfaces[0], palette.body, "terminal-default body is not quantized in 256-color mode");
      for (const token of tokens) {
        const color = palette.color(token);
        assert.ok(Math.abs(colorToOklch(color).h - colorToOklch(source.colors[token]).h) < 1e-10, `${token}: retain theme hue`);
        assert.ok(Math.abs(colorToOklch(color).c - colorToOklch(source.colors[token]).c) < 1e-10, `${token}: retain full theme chroma`);
        const minimum = ["dim", "muted", "syntaxComment"].includes(token) ? 5 : 6.5;
        for (const background of palette.surfaces) {
          assert.ok(contrastRatio(renderedColor(color, mode), background) >= minimum, `${token}: insufficient rendered contrast`);
        }
      }
      assert.ok(contrastRatio(renderedColor(palette.color("borderMuted"), mode), palette.surfaces[0]!) >= 1.9);
      assert.notEqual(colorToHex(palette.selection), colorToHex(palette.body));
      const row = colorToOklch(diffBackground(source, "added"));
      const word = colorToOklch(diffBackground(source, "added", true));
      assert.ok(name === "dark" ? word.l > row.l : word.l < row.l);
      assert.ok(word.c >= row.c);
      assert.equal(JSON.stringify(source.colors), before, "never mutate the global theme");
    } finally { host.setTerminalColors({}); }
  });
}

test("bright text is softened, dim text is lifted and monochrome hues stay neutral", () => {
  try {
    host.setTerminalColors({ background: { r: 19, g: 20, b: 25 } });
    const original = theme("dark");
    const colors = { ...original.colors, text: parseColor("#ffffff"), dim: parseColor("#46474f"), accent: oklchColor(0.7, 0, 0) };
    const source = { ...original, colors } as Theme;
    const palette = drawerPalette(source);
    assert.ok(contrastRatio(palette.color("text"), palette.body) < contrastRatio(colors.text, palette.body));
    assert.ok(contrastRatio(palette.color("dim"), palette.body) > contrastRatio(colors.dim, palette.body));
    assert.equal(colorToOklch(palette.color("accent")).c, 0);
  } finally { host.setTerminalColors({}); }
});

test("syntax adaptation preserves text, attributes and backgrounds, including combined SGRs", () => {
  const palette = drawerPalette(theme("dark"));
  for (const sgr of ["34", "94", "38;5;67", "38;2;71;159;250", "1;3;38;2;71;159;250;48;5;236"]) {
    const input = `\x1b[${sgr}mconst 界 = 1;\x1b[39m`;
    const output = palette.syntax(input);
    assert.equal(stripVTControlCharacters(output), "const 界 = 1;");
    // Already-readable theme colors may now survive unchanged; contrast is the invariant.
    const rgb = output.match(/\x1b\[38;2;(\d+);(\d+);(\d+)m/)!;
    assert.ok(rgb);
    for (const surface of palette.surfaces) assert.ok(contrastRatio(rgbColor(+rgb[1]!, +rgb[2]!, +rgb[3]!), surface) >= 6.5);
    if (sgr.startsWith("1;")) {
      assert.ok(output.includes("\x1b[1m") && output.includes("\x1b[3m") && output.includes("\x1b[48;5;236m"));
    }
  }
  const faint = palette.syntax("\x1b[2;34mcomment\x1b[22m");
  assert.ok(!faint.includes("\x1b[2m"), "faint must not undo the contrast floor");
  const nested = palette.fg("toolDiffContext", palette.syntax("\x1b[34mconst\x1b[39m plain\x1b[0m tail"));
  const base = foregroundAnsi(palette.color("toolDiffContext"), "truecolor");
  assert.ok(nested.includes("\x1b[39m" + base + " plain"));
  assert.ok(nested.includes("\x1b[0m" + base + " tail"));
  assert.equal(stripVTControlCharacters(nested), "const plain tail");
  assert.deepEqual(renderedColor(indexedColor(67), "256color"), indexedColor(67));
});

test("palette cache follows terminal reports, theme replacement, mode and appearance", () => {
  try {
    const source = theme("dark");
    host.setTerminalColors({ background: { r: 19, g: 20, b: 25 } });
    const first = drawerPalette(source);
    assert.equal(drawerPalette(source), first);
    host.setTerminalColors({ background: { r: 36, g: 27, b: 45 } });
    const next = drawerPalette(source);
    assert.notEqual(next, first);
    assert.notEqual(colorToHex(next.body), colorToHex(first.body));
    const changed = { ...source, colors: { ...source.colors, accent: parseColor("#ff8866") } } as Theme;
    assert.notEqual(colorToHex(drawerPalette(changed).color("accent")), colorToHex(next.color("accent")));
    assert.notEqual(drawerPalette({ ...source, getColorMode: () => "256color" } as Theme), next);
    assert.notEqual(drawerPalette({ ...source, appearance: "light" } as Theme), next);
    Object.assign(source, { appearance: "light" });
    const light = drawerPalette(source);
    assert.notEqual(light, next, "appearance changes refresh derived colors even when the terminal background stays the same");
    assert.equal(colorToHex(light.body), colorToHex(next.body));
    assert.ok(colorToOklch(light.selection).l < colorToOklch(light.body).l);
  } finally { host.setTerminalColors({}); }
});
