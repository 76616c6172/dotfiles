import assert from "node:assert/strict";
import { test } from "node:test";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { colorToHex, colorToOklch, oklchColor, parseColor } from "@earendil-works/pi-tui";
import { bodyBackground, bodyBackgroundAnsi, diffBackground, terminalBackground, TERMINAL_BACKGROUND } from "../background.ts";
import { DiffPreview } from "../diff-preview.ts";
import type { Change } from "../git.ts";

// Test-only access to the host's color-report ingress; production uses only public Theme APIs.
const host = await import(new URL("./modes/interactive/theme/theme.js", import.meta.resolve("@earendil-works/pi-coding-agent")).href);

test("body uses Pi's unmodified terminal reports, fallback and live changes", () => {
  const dark = host.getThemeByName("dark") as Theme;
  const light = host.getThemeByName("light") as Theme;
  try {
    host.setTerminalColors({});
    assert.equal(colorToHex(bodyBackground(dark)), "#000000");
    assert.equal(colorToHex(bodyBackground(light)), "#ffffff");
    host.setTerminalColors({ background: { r: 19, g: 20, b: 25 } });
    for (const theme of [dark, light]) {
      assert.equal(bodyBackground(theme), terminalBackground(theme));
      assert.equal(colorToHex(bodyBackground(theme)), "#131419", "reported color wins over theme appearance");
    }
    const change: Change = { id: "work:a.ts", path: "a.ts", fingerprint: "same", state: "unstaged",
      rows: [{ kind: "added", text: "const value = 1;", newLine: 1 }], hunks: [], added: 1, removed: 0, limited: false };
    const preview = new DiffPreview((text) => [text]);
    preview.prepare(change, dark);
    const before = preview.renderRow(0, 50);
    host.setTerminalColors({ background: { r: 36, g: 27, b: 45 } });
    assert.equal(colorToHex(bodyBackground(dark)), "#241b2d");
    preview.prepare(change, dark);
    const after = preview.renderRow(0, 50);
    assert.notEqual(after, before, "terminal color changes refresh derived tints even with unchanged file/theme");
    assert.ok(before.endsWith(TERMINAL_BACKGROUND) && after.endsWith(TERMINAL_BACKGROUND));
  } finally { host.setTerminalColors({}); }
});

test("theme panel and accent colors never warm, brighten or tint the body", () => {
  const original = host.getThemeByName("dark") as Theme;
  const colors = { ...original.colors, warning: oklchColor(0.7, 0.1, 250), customMessageBg: parseColor("#241B2D") };
  const theme = { colors, appearance: "dark", getColorMode: () => "truecolor" } as Theme;
  try {
    host.setTerminalColors({ background: { r: 19, g: 20, b: 25 } });
    const first = bodyBackground(theme);
    for (const panel of ["#ffffff", "#000000", "#00ff00"]) {
      colors.customMessageBg = parseColor(panel);
      colors.warning = oklchColor(0.7, 0.1, 75);
      assert.equal(bodyBackground(theme), first);
      assert.equal(colorToHex(bodyBackground(theme)), "#131419");
    }
  } finally { host.setTerminalColors({}); }
});

test("body paints the native default in both color modes while derived highlights retain their strength", () => {
  try {
    for (const name of ["dark", "light"] as const) for (const mode of ["truecolor", "256color"] as const) {
      const original = host.getThemeByName(name) as Theme;
      const theme = { colors: original.colors, appearance: name, getColorMode: () => mode } as Theme;
      host.setTerminalColors({ background: name === "dark" ? { r: 19, g: 20, b: 25 } : { r: 240, g: 238, b: 235 } });
      const body = bodyBackground(theme);
      assert.equal(body, terminalBackground(theme));
      assert.equal(bodyBackgroundAnsi(theme), "\x1b[49m", "do not paint a guessed or quantized RGB body");
      for (const kind of ["added", "removed"] as const) for (const emphasis of [false, true]) {
        const tint = colorToOklch(diffBackground(theme, kind, emphasis));
        const shift = (name === "dark" ? 1 : -1) * (emphasis ? 0.045 : 0.02);
        assert.ok(Math.abs(tint.l - colorToOklch(body).l - shift) < 1e-10);
        assert.equal(tint.h, colorToOklch(theme.colors[kind === "added" ? "toolDiffAdded" : "toolDiffRemoved"]).h);
      }
      host.setTerminalColors({});
      assert.equal(bodyBackgroundAnsi(theme), "\x1b[49m", "without a report, only calculations use the fallback");
    }
  } finally { host.setTerminalColors({}); }
});
