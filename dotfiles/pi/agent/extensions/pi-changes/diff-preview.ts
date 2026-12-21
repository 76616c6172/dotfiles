import { getLanguageFromPath, highlightCode, type Theme } from "@earendil-works/pi-coding-agent";
import { backgroundAnsi, sliceByColumn, truncateToWidth, visibleWidth, type Color } from "@earendil-works/pi-tui";
import { diffWordsWithSpace } from "diff";
import type { Change } from "./git.ts";
import { safeText } from "./safe-text.ts";
import { bodyBackground, bodyBackgroundAnsi, diffBackground } from "./background.ts";
import { drawerPalette, type DrawerPalette } from "./palette.ts";
import { columnSpans, type Span } from "./text-spans.ts";
export { diffBackground } from "./background.ts";

const resetText = "\x1b[39;22;23;24m";
const fit = (text: string, width: number) => truncateToWidth(text, Math.max(0, width), "…", true);

/** Bounded word comparison for paired replacement lines; unpaired lines retain their row tint. */
export function inlineChanges(before: string, after: string): { removed: Span[]; added: Span[] } {
  const empty = { removed: [], added: [] };
  if (before === after || before.length > 700 || after.length > 700) return empty;
  const parts = diffWordsWithSpace(before, after, { timeout: 5, maxEditLength: 128 });
  if (!parts) return empty;
  const removed: Span[] = [], added: Span[] = [];
  let oldOffset = 0, newOffset = 0;
  for (const part of parts) {
    if (part.removed) removed.push({ start: oldOffset, end: oldOffset + part.value.length });
    if (part.added) added.push({ start: newOffset, end: newOffset + part.value.length });
    if (!part.added) oldOffset += part.value.length;
    if (!part.removed) newOffset += part.value.length;
  }
  return { removed: columnSpans(before, removed), added: columnSpans(after, added) };
}

/** One source row per screen row keeps the drawer's scroll and hunk offsets stable. */
export class DiffPreview {
  private change?: Change;
  private theme?: Theme;
  private palette?: DrawerPalette;
  private colors?: Theme["colors"];
  private base?: Color;
  private bodyAnsi = "";
  private language?: string;
  private numberWidth = 2;
  private backgrounds!: Record<"added" | "removed", { row: string; word: string }>;
  private recent?: Change["recent"];
  private recentRows = new Set<number>();
  private pairs = new Map<number, number>();
  private spans = new Map<number, Span[]>();
  private code = new Map<number, string>();

  // Injection keeps cache/fallback tests independent of Pi's global active syntax theme.
  private readonly highlight: typeof highlightCode;
  constructor(highlight: typeof highlightCode = highlightCode) { this.highlight = highlight; }

  invalidate(): void {
    this.change = undefined;
    this.code.clear();
    this.spans.clear();
    this.pairs.clear();
    this.recentRows.clear();
  }

  prepare(change: Change, theme: Theme): void {
    const base = bodyBackground(theme);
    const paletteColors = drawerPalette(theme);
    if (this.change?.id === change.id && this.change.fingerprint === change.fingerprint
      && this.change.path === change.path && this.recent === change.recent
      && this.theme === theme && this.colors === theme.colors && this.base === base && this.palette === paletteColors) return;
    this.invalidate();
    this.change = change;
    this.theme = theme;
    this.colors = theme.colors;
    this.base = base;
    this.palette = paletteColors;
    this.bodyAnsi = bodyBackgroundAnsi(theme);
    const palette = (surface: Color) => {
      const background = (kind: "added" | "removed", emphasis = false) =>
        backgroundAnsi(diffBackground(theme, kind, emphasis, surface), theme.getColorMode());
      return {
        added: { row: background("added"), word: background("added", true) },
        removed: { row: background("removed"), word: background("removed", true) },
      };
    };
    this.backgrounds = palette(base);
    this.recent = change.recent;
    this.recentRows = new Set(change.recent?.rows.map((row) => row.index) ?? []);
    this.language = getLanguageFromPath(change.path);
    this.numberWidth = Math.max(2, ...change.rows.map((row) => String(row.newLine ?? row.oldLine ?? "").length));
    // Pair adjacent removal/addition runs positionally, as the edit renderer does.
    // Never pair across context, hunk headings, or metadata notes.
    for (let i = 0; i < change.rows.length;) {
      if (change.rows[i]?.kind !== "removed") { i++; continue; }
      const start = i;
      while (change.rows[i]?.kind === "removed") i++;
      const addedStart = i;
      while (change.rows[i]?.kind === "added") i++;
      const count = Math.min(addedStart - start, i - addedStart);
      for (let j = 0; j < count; j++) {
        this.pairs.set(start + j, addedStart + j);
        this.pairs.set(addedStart + j, start + j);
      }
    }
  }

  private inlineSpans(index: number): Span[] {
    if (!this.spans.has(index)) {
      const other = this.pairs.get(index);
      if (other === undefined) this.spans.set(index, []);
      else {
        const removed = Math.min(index, other), added = Math.max(index, other);
        const diff = inlineChanges(safeText(this.change!.rows[removed]!.text), safeText(this.change!.rows[added]!.text));
        this.spans.set(removed, diff.removed);
        this.spans.set(added, diff.added);
      }
    }
    return this.spans.get(index)!;
  }

  private rowBackground(index: number): string {
    const kind = this.change!.rows[index]!.kind;
    if (kind !== "added" && kind !== "removed") return this.bodyAnsi;
    return this.backgrounds[kind].row;
  }

  private renderCode(index: number): string {
    const cached = this.code.get(index);
    if (cached !== undefined) return cached;
    const row = this.change!.rows[index]!;
    const theme = this.palette!;
    const text = safeText(row.text);
    let highlighted = text;
    // Avoid expensive grammars on generated/minified lines. Unknown extensions stay plain.
    if (this.language && text.length <= 4000) {
      try { highlighted = this.highlight(text, this.language)[0] ?? text; } catch { /* Plain text fallback. */ }
    }
    highlighted = theme.fg("toolDiffContext", theme.syntax(highlighted));
    const semantic = row.kind === "added" || row.kind === "removed" ? this.inlineSpans(index) : [];
    if (semantic.length) {
      const base = this.rowBackground(index);
      const word = row.kind === "added" || row.kind === "removed" ? this.backgrounds[row.kind].word : base;
      // Recency affects only the gutter; code keeps its ordinary semantic tints.
      const width = visibleWidth(text);
      const stops = [...new Set([0, width, ...semantic.flatMap((span) => [span.start, span.end])])].sort((a, b) => a - b);
      let result = "", wordIndex = 0;
      for (let i = 0; i + 1 < stops.length; i++) {
        const start = stops[i]!, end = stops[i + 1]!;
        while (wordIndex < semantic.length && semantic[wordIndex]!.end <= start) wordIndex++;
        const background = semantic[wordIndex] && semantic[wordIndex]!.start <= start ? word : base;
        const part = sliceByColumn(highlighted, start, end - start, true);
        result += background + part.replace(/\x1b\[(?:0|49)?m/g, (reset) => reset + background);
      }
      highlighted = result + base;
    }
    this.code.set(index, highlighted);
    return highlighted;
  }

  renderRow(index: number, width: number, horizontal = 0): string {
    const row = this.change?.rows[index];
    const theme = this.palette;
    if (!row || !theme) return " ".repeat(Math.max(0, width));
    if (row.kind === "hunk" || row.kind === "note") {
      return this.bodyAnsi + fit(theme.fg(this.recent && !this.change!.hunks.length ? "mdListBullet" : "dim", safeText(row.text)), width) + this.bodyAnsi;
    }
    const color = row.kind === "added" ? "toolDiffAdded" : row.kind === "removed" ? "toolDiffRemoved" : "dim";
    const number = String(row.newLine ?? row.oldLine ?? "").padStart(this.numberWidth);
    const marker = row.kind === "context" ? "│" : "▌";
    const gutter = theme.fg(color, `${number} `) + theme.fg(this.recentRows.has(index) ? "mdListBullet" : color, `${marker} `);
    const codeWidth = Math.max(0, width - this.numberWidth - 3);
    const content = sliceByColumn(this.renderCode(index), horizontal, codeWidth, true);
    const background = this.rowBackground(index);
    // End cropped word emphasis before padding; tint the entire preview row, including
    // its gutter and empty columns, then restore the panel for neighboring UI.
    const line = fit(gutter + content + resetText + background, width);
    return background + line.replace(/\x1b\[(?:0|49)?m/g, (reset) => reset + background)
      + this.bodyAnsi;
  }
}
