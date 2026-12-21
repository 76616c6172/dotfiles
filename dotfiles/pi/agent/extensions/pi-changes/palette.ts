import type { Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import { backgroundAnsi, colorToOklch, colorToRgb, foregroundAnsi, indexedColor, oklchColor, rgbColor, type Color, type TerminalColorMode } from "@earendil-works/pi-tui";
import { bodyBackground, diffBackground } from "./background.ts";

/** Measure the gamut-mapped RGB, not the requested perceptual lightness. */
function luminance(color: Color): number {
  const { r, g, b } = colorToRgb(color);
  const linear = (n: number) => n / 255 <= 0.04045 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4;
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function contrastRatio(first: Color, second: Color): number {
  const a = luminance(first), b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** Include Pi's 256-color quantization in the contrast calculation. */
export function renderedColor(color: Color, mode: TerminalColorMode): Color {
  const indexed = foregroundAnsi(color, mode).match(/^\x1b\[38;5;(\d+)m$/);
  return indexed ? indexedColor(Number(indexed[1])) : color;
}

export class DrawerPalette {
  readonly body: Color;
  readonly selection: Color;
  readonly surfaces: readonly Color[];
  private readonly mode: TerminalColorMode;
  private readonly theme: Theme;
  private readonly foregrounds = new Map<string, Color>();
  private readonly syntaxColors = new Map<string, string>();

  constructor(theme: Theme) {
    this.theme = theme;
    this.mode = theme.getColorMode();
    this.body = bodyBackground(theme);
    const base = colorToOklch(this.body);
    const selected = colorToOklch(theme.colors.selectedBg);
    // Keep selection near Pi's background, borrowing only a little of its theme hue.
    const radians = Math.PI / 180;
    const a = base.c * 0.75 * Math.cos(base.h * radians) + Math.min(selected.c, 0.04) * 0.25 * Math.cos(selected.h * radians);
    const b = base.c * 0.75 * Math.sin(base.h * radians) + Math.min(selected.c, 0.04) * 0.25 * Math.sin(selected.h * radians);
    this.selection = oklchColor(Math.max(0, Math.min(1, base.l + (theme.appearance === "dark" ? 0.045 : -0.045))),
      Math.hypot(a, b), (Math.atan2(b, a) / radians + 360) % 360);
    // The terminal-default body is not quantized, even in 256-color mode.
    this.surfaces = [this.body, ...[this.selection,
      ...(["added", "removed"] as const).flatMap((kind) => [diffBackground(theme, kind), diffBackground(theme, kind, true)])]
      .map((color) => renderedColor(color, this.mode))];
  }

  /** Preserve text hue/saturation and tune contrast for crisp text and quieter decoration. */
  private soften(source: Color, decoration = false, quiet = false): Color {
    const original = colorToOklch(source);
    const chroma = original.c * (decoration ? 0.85 : 1);
    const surfaces = decoration ? [this.surfaces[0]!] : this.surfaces;
    const contrast = (color: Color) => Math.min(...surfaces.map((bg) => contrastRatio(renderedColor(color, this.mode), bg)));
    const target = decoration ? 2 : quiet
      ? Math.max(5, Math.min(6, contrast(source)))
      : Math.max(6.5, Math.min(12, contrast(source)));
    const at = (l: number) => oklchColor(l, chroma, original.h);
    // Choose polarity from the actual surface, even if terminal and theme appearance disagree.
    const end = contrast(at(1)) >= contrast(at(0)) ? 1 : 0;
    let pass = end, fail = colorToOklch(this.body).l;
    // Extreme/mixed surfaces may make the target impossible; retain the best endpoint.
    if (contrast(at(pass)) >= target) {
      for (let i = 0; i < 20; i++) {
        const mid = (pass + fail) / 2;
        if (contrast(at(mid)) >= target) pass = mid;
        else fail = mid;
      }
    }
    return at(pass);
  }

  color(token: ThemeColor): Color {
    let color = this.foregrounds.get(token);
    if (!color) {
      color = this.soften(this.theme.colors[token], token.startsWith("border"),
        token === "dim" || token === "muted" || token === "syntaxComment");
      this.foregrounds.set(token, color);
    }
    return color;
  }

  fg(token: ThemeColor, text: string): string {
    const ansi = foregroundAnsi(this.color(token), this.mode);
    return ansi + text.replace(/\x1b\[(?:0|39)?m/g, (reset) => reset + ansi) + "\x1b[39m";
  }

  selected(text: string): string { return backgroundAnsi(this.selection, this.mode) + text + "\x1b[49m"; }
  bold(text: string): string { return this.theme.bold(text); }

  /** Pi's highlighter uses the global theme. Recolor its foreground SGRs locally,
   * retaining syntax hues, attributes and all source text; never change Pi's theme.
   */
  syntax(text: string): string {
    return text.replace(/\x1b\[([\d;]*)m/g, (escape, raw: string) => {
      const codes = raw === "" ? [0] : raw.split(";").map(Number);
      let output = "";
      for (let i = 0; i < codes.length; i++) {
        const code = codes[i]!;
        let color: Color | undefined;
        if ((code === 38 || code === 48) && (codes[i + 1] === 2 || codes[i + 1] === 5)) {
          const size = codes[i + 1] === 2 ? 5 : 3;
          if (i + size > codes.length) return escape;
          const params = codes.slice(i, i + size);
          i += size - 1;
          if (code === 48) { output += `\x1b[${params.join(";")}m`; continue; }
          color = params[1] === 2 ? rgbColor(params[2]!, params[3]!, params[4]!) : indexedColor(params[2]!);
        } else if (code >= 30 && code <= 37) color = indexedColor(code - 30);
        else if (code >= 90 && code <= 97) color = indexedColor(code - 90 + 8);
        if (color) {
          const key = JSON.stringify(color);
          let ansi = this.syntaxColors.get(key);
          if (!ansi) {
            ansi = foregroundAnsi(this.soften(color), this.mode);
            this.syntaxColors.set(key, ansi);
          }
          output += ansi;
        } else if (code !== 2) output += `\x1b[${code}m`;
        // Faint would undo the computed contrast. Bold/italic/underline stay intact.
      }
      return output;
    });
  }
}

const palettes = new WeakMap<Theme, { base: Color; colors: Theme["colors"]; mode: TerminalColorMode; appearance: Theme["appearance"]; palette: DrawerPalette }>();
export function drawerPalette(theme: Theme): DrawerPalette {
  const base = bodyBackground(theme), colors = theme.colors, mode = theme.getColorMode(), appearance = theme.appearance;
  let cached = palettes.get(theme);
  if (!cached || cached.base !== base || cached.colors !== colors || cached.mode !== mode || cached.appearance !== appearance) {
    cached = { base, colors, mode, appearance, palette: new DrawerPalette(theme) };
    palettes.set(theme, cached);
  }
  return cached.palette;
}
