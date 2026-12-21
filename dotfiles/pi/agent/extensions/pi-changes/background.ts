import { Theme, type ThemeBg, type ThemeColor } from "@earendil-works/pi-coding-agent";
import { colorToOklch, oklchColor, type Color } from "@earendil-works/pi-tui";

export const TERMINAL_BACKGROUND = "\x1b[49m";
const probes = new WeakMap<Theme, Theme>();

/** Use Pi's reported terminal background (and its light/dark fallback) for color math.
 * A default-color Theme resolves through Pi's existing terminal-color tracking,
 * avoiding extra OSC queries or reading terminal config.
 */
export function terminalBackground(theme: Theme): Color {
  let probe = probes.get(theme);
  if (!probe || probe.appearance !== theme.appearance) {
    const backgrounds: Record<ThemeBg, string> = {
      selectedBg: "", searchMatchBg: "", userMessageBg: "", customMessageBg: "",
      toolPendingBg: "", toolSuccessBg: "", toolErrorBg: "",
    };
    const foregrounds = Object.fromEntries(Object.keys(theme.colors)
      .filter((key) => !(key in backgrounds)).map((key) => [key, ""])) as Record<ThemeColor, string>;
    probe = new Theme(foregrounds, backgrounds, theme.getColorMode(), { appearance: theme.appearance });
    probes.set(theme, probe);
  }
  return probe.colors.customMessageBg;
}

/** Use the same unmodified background as Pi for all derived colors. */
export function bodyBackground(theme: Theme): Color {
  return terminalBackground(theme);
}

export function bodyBackgroundAnsi(_theme: Theme): string {
  // Paint the terminal default, not an RGB guess or a 256-color approximation.
  return TERMINAL_BACKGROUND;
}

/** Preserve semantic hues instead of mixing them with a potentially opposing panel hue. */
export function diffBackground(theme: Theme, kind: "added" | "removed", emphasis = false, background = bodyBackground(theme)): Color {
  const base = colorToOklch(background);
  const accent = colorToOklch(theme.colors[kind === "added" ? "toolDiffAdded" : "toolDiffRemoved"]);
  // Equal perceptual lightness/chroma budgets balance red and green. Respect muted
  // or monochrome themes rather than inventing saturation, and let Pi gamut-map.
  const direction = theme.appearance === "light" ? -1 : 1;
  const lightness = Math.max(0, Math.min(1, base.l + direction * (emphasis ? 0.045 : 0.02)));
  return oklchColor(lightness, Math.min(accent.c, emphasis ? 0.035 : 0.015), accent.h);
}
