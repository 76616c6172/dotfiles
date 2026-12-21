import type { Theme } from "@earendil-works/pi-coding-agent";
import { Container, matchesKey, sliceByColumn, truncateToWidth, visibleWidth, type Component, type TUI, type TuiAltScreen, type TuiMouseEvent, type TuiMouseEventResult } from "@earendil-works/pi-tui";
import type { Change, ChangesSnapshot } from "./git.ts";
import { DiffPreview } from "./diff-preview.ts";
import { buildFileTree } from "./file-tree.ts";
import { TERMINAL_BACKGROUND, bodyBackgroundAnsi } from "./background.ts";
import { safeText } from "./safe-text.ts";
import { drawerPalette } from "./palette.ts";
export { safeText } from "./safe-text.ts";

const fit = (text: string, width: number) => truncateToWidth(text, Math.max(0, width), "…", true);

/** Spend the path budget on the basename first, then its nearest directories. */
export function compactFilePath(path: string, width: number): { directory: string; filename: string } {
  const safe = safeText(path);
  const split = safe.lastIndexOf("/") + 1;
  const directory = safe.slice(0, split);
  const filename = safe.slice(split);
  const filenameWidth = visibleWidth(filename);
  if (width <= 0) return { directory: "", filename: "" };
  if (filenameWidth > width) {
    if (width === 1) return { directory: "", filename: "…" };
    const dot = filename.lastIndexOf(".");
    const extensionWidth = dot > 0 ? visibleWidth(filename.slice(dot)) : 0;
    const tailWidth = Math.min(width - 2, Math.max(extensionWidth, Math.floor((width - 1) / 2)));
    const head = sliceByColumn(filename, 0, width - 1 - tailWidth, true);
    const tail = sliceByColumn(filename, filenameWidth - tailWidth, tailWidth, true);
    return { directory: "", filename: `${head}…${tail}` };
  }
  const remaining = width - filenameWidth;
  const directoryWidth = visibleWidth(directory);
  const shownDirectory = directoryWidth <= remaining ? directory : remaining > 0
    ? "…" + sliceByColumn(directory, directoryWidth - remaining + 1, remaining - 1, true) : "";
  return { directory: shownDirectory, filename };
}

/** Public Container children preserve Pi's mounted, top-to-bottom dock order. */
function componentsAfter(components: readonly Component[], target: Component): Component[] | undefined {
  // The dock is at the bottom: find it before walking any conversation history.
  for (let i = components.length - 1; i >= 0; i--) {
    const component = components[i]!;
    if (component === target) return components.slice(i + 1);
    if (component instanceof Container) {
      const tail = componentsAfter(component.children, target);
      if (tail) return [...tail, ...components.slice(i + 1)];
    }
  }
  return undefined;
}

export class ChangesDrawer implements Component {
  focused = false;
  expanded = false;
  private autoOpen = true;
  private skipInitialAutoOpen: boolean;
  private seenChanges = new Map<string, string>();
  private autoOpenButton?: { start: number; end: number };
  private snapshot: ChangesSnapshot = { changes: [], started: "" };
  private selected = 0;
  private fileTop = 0;
  private fileTree = buildFileTree([]);
  private offsets = new Map<string, number>();
  private activeHunks = new Map<string, { fingerprint: string; index: number }>();
  private horizontal = 0;
  private previousFocus: Component | null = null;
  private focusTarget?: Component;
  private width = 0;
  private height = 0;
  private framed = false;
  private hasFooter = false;
  private bodyHeight = 0;
  private fileWidth = 0;
  private previewHeight = 0;
  private readonly tui: TUI;
  private readonly getTheme: () => Theme;
  private readonly onInteraction: () => void;
  private readonly diffPreview = new DiffPreview();
  private readonly removeTabListener: () => void;
  private disposed = false;

  constructor(tui: TUI, getTheme: () => Theme, onInteraction = () => {}, openInitially = true) {
    this.tui = tui;
    this.getTheme = getTheme;
    this.onInteraction = onInteraction;
    this.skipInitialAutoOpen = !openInitially;
    this.removeTabListener = tui.addInputListener((data) => this.handleTab(data));
  }
  get changes(): readonly Change[] { return this.snapshot.changes; }
  get selection(): Change | undefined { return this.snapshot.changes[this.selected]; }
  get offset(): number { return this.offsets.get(this.selection?.id ?? "") ?? 0; }
  get focusReturnTarget(): Component | null { return this.previousFocus; }

  update(snapshot: ChangesSnapshot): void {
    const old = this.selection;
    const oldRow = old?.rows[this.offset];
    const tree = buildFileTree(snapshot.changes);
    const structureChanged = tree.files.length !== this.changes.length
      || tree.files.some((file, index) => file.id !== this.changes[index]?.id || file.path !== this.changes[index]?.path);
    this.fileTree = tree;
    this.snapshot = { ...snapshot, changes: tree.files };
    const retained = old ? this.changes.findIndex((change) => change.id === old.id) : -1;
    this.selected = retained >= 0 ? retained : Math.min(this.selected, Math.max(0, this.changes.length - 1));
    if (structureChanged && this.bodyHeight) this.revealSelection();
    const selected = this.selection;
    if (old && selected?.id === old.id && old.fingerprint !== selected.fingerprint && oldRow) {
      // Keep the line being read in view when edits insert lines above it.
      const candidates = selected.rows.flatMap((row, index) => row.kind === oldRow.kind && row.text === oldRow.text ? [index] : []);
      if (candidates.length) this.offsets.set(selected.id, candidates.reduce((a, b) => Math.abs(a - this.offset) <= Math.abs(b - this.offset) ? a : b));
    }
    const ids = new Set(snapshot.changes.map((change) => change.id));
    for (const id of this.offsets.keys()) if (!ids.has(id)) this.offsets.delete(id);
    for (const id of this.activeHunks.keys()) if (!ids.has(id)) this.activeHunks.delete(id);
    if (!snapshot.error) {
      // Polls, staging-only status changes and disappearing diffs are not new work.
      const changed = snapshot.changes.some((change) => this.seenChanges.get(change.id) !== change.fingerprint);
      this.seenChanges = new Map(snapshot.changes.map((change) => [change.id, change.fingerprint]));
      if (this.autoOpen && !this.skipInitialAutoOpen && changed) this.open(false);
    }
    this.skipInitialAutoOpen = false;
    this.renderAgain();
  }

  toggle(): void {
    if (this.expanded) this.collapse();
    else this.open();
  }
  open(focus = true): void {
    this.expanded = true;
    if (focus) {
      this.takeFocus();
      this.onInteraction();
    }
    this.renderAgain();
  }
  collapse(): void {
    this.expanded = false;
    this.releaseFocus();
  }
  private releaseFocus(): void {
    if (this.focused) this.tui.setFocus(this.previousFocus);
    this.previousFocus = null;
    this.renderAgain();
  }
  /** A mounted keyboard owner keeps native viewport scrolling outside overlay focus. */
  setFocusTarget(target: Component | undefined): void { this.focusTarget = target; }
  private takeFocus(): void {
    if (this.focused) return;
    // Both exported renderers expose this public getter; no private layout access.
    // Feature-detect it so an older host never strands keyboard focus in a widget.
    const host = this.tui as TUI & Partial<Pick<TuiAltScreen, "getFocusedComponent">>;
    if (typeof host.getFocusedComponent !== "function") return;
    this.previousFocus = host.getFocusedComponent();
    this.tui.setFocus(this.focusTarget ?? this);
  }
  private toggleAutoOpen(): void {
    this.autoOpen = !this.autoOpen;
    this.renderAgain();
  }
  private renderAgain(): void { this.tui.requestRender(); }
  invalidate(): void { this.diffPreview.invalidate(); }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.removeTabListener();
    this.collapse();
  }
  private handleTab(data: string): { consume: true } | undefined {
    if (this.disposed || !this.height || !this.width || !matchesKey(data, "tab")) return;
    const host = this.tui as TUI & { getFocusedComponent?(): Component | null; isOverlayFocused?(): boolean };
    // Guarded Pi overlay-focus probe: even editor-like dialogs retain their Tab.
    if (host.isOverlayFocused?.()) return;
    const target = host.getFocusedComponent?.();
    if (!target) return;
    if (target !== this && target !== this.focusTarget) {
      // Public editor capabilities distinguish the prompt from selectors/dialogs.
      // Visible completions keep Tab; otherwise the visible drawer owns this key.
      const editor = target as Component & { getText?: () => string; isShowingAutocomplete?: () => boolean };
      if (typeof editor.getText !== "function" || typeof editor.isShowingAutocomplete !== "function"
        || editor.isShowingAutocomplete()) return;
    }
    this.toggle();
    return { consume: true };
  }

  private choose(index: number): void {
    this.selected = Math.max(0, Math.min(this.changes.length - 1, index));
    this.revealSelection();
    this.horizontal = 0;
    this.renderAgain();
  }
  private currentHunk(change: Change): number {
    if (!change.hunks.length) return -1;
    const active = this.activeHunks.get(change.id);
    if (active?.fingerprint === change.fingerprint) return Math.min(active.index, change.hunks.length - 1);
    this.activeHunks.delete(change.id);
    const offset = this.offsets.get(change.id) ?? 0;
    return Math.max(0, change.hunks.findLastIndex((row) => row <= offset));
  }
  private scroll(amount: number, hunk?: number): void {
    const selected = this.selection;
    if (!selected) return;
    const previous = this.offset;
    const maximum = Math.max(0, selected.rows.length - Math.max(1, this.previewHeight));
    this.offsets.set(selected.id, Math.max(0, Math.min(maximum, previous + amount)));
    if (hunk !== undefined) this.activeHunks.set(selected.id, { fingerprint: selected.fingerprint, index: hunk });
    else if (this.offset !== previous) this.activeHunks.delete(selected.id);
    this.renderAgain();
  }
  private hunk(direction: number): void {
    const selected = this.selection;
    if (!selected?.hunks.length) return;
    // Track the destination, not the clamped scroll offset: several final hunks
    // may share one viewport, but each still needs a distinct place in the cycle.
    const index = (this.currentHunk(selected) + direction + selected.hunks.length) % selected.hunks.length;
    this.scroll(selected.hunks[index]! - this.offset, index);
  }

  handleInput(data: string): void {
    if (matchesKey(data, "tab") || matchesKey(data, "ctrl+alt+d")) this.toggle();
    else if (matchesKey(data, "escape")) this.releaseFocus();
    else if (matchesKey(data, "up") || matchesKey(data, "k")) this.choose(this.selected - 1);
    else if (matchesKey(data, "down") || matchesKey(data, "j")) this.choose(this.selected + 1);
    else if (matchesKey(data, "a")) this.toggleAutoOpen();
    else if (matchesKey(data, "n")) this.hunk(1);
    else if (matchesKey(data, "shift+n")) this.hunk(-1);
    else if (data === "[") { this.horizontal = Math.max(0, this.horizontal - 12); this.renderAgain(); }
    else if (data === "]") { this.horizontal = Math.min(4096, this.horizontal + 12); this.renderAgain(); }
    else {
      // Resume the editor without changing the drawer's visibility.
      const editor = this.previousFocus;
      this.releaseFocus();
      editor?.handleInput?.(data);
    }
  }

  handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
    // Let native selection finish even when a preview drag crosses a control/border.
    if (event.type === "drag" || event.type === "release") return undefined;
    const inset = this.framed ? 1 : 0;
    const x = event.x - inset, y = event.y - inset;
    const header = event.y >= 0 && event.y <= inset;
    const footer = this.height > 1 && event.y >= this.height - (this.hasFooter ? 2 : 1) && event.y < this.height;
    if (event.y < 0 || event.y >= this.height || (!this.expanded && !header && !footer)) return undefined;
    // Side borders are decoration, never file rows or narrow-view navigation targets.
    if (this.framed && (x < 0 || x >= this.width) && !header && !footer) return { handled: true, render: false };
    if (event.type === "wheel" && this.expanded) {
      if (this.fileWidth && x < this.fileWidth) {
        this.fileTop = Math.max(0, Math.min(Math.max(0, this.fileTree.rows.length - Math.max(1, this.bodyHeight)), this.fileTop + (event.wheelDelta ?? 0)));
        this.renderAgain();
      } else this.scroll(event.wheelDelta ?? 0);
      return { handled: true };
    }
    if (event.button !== "left") return undefined;
    const control = header || footer || (this.expanded && (this.fileWidth ? x < this.fileWidth : y === 1));
    // Consuming a press captures the gesture and suppresses Pi's text selection.
    // Only controls need that; the preview keeps native drag/word/line selection.
    if (event.type === "press") return control ? { handled: true, render: false } : undefined;
    if (event.type !== "click" || (!control && (event.clickCount ?? 1) > 1)) return undefined;
    if (this.autoOpenButton && event.y === inset && x >= this.autoOpenButton.start && x < this.autoOpenButton.end) this.toggleAutoOpen();
    else if (header || footer) this.toggle();
    else if (this.expanded) {
      if (this.fileWidth && x < this.fileWidth && y >= 1 && y <= this.bodyHeight) {
        const row = this.fileTree.rows[this.fileTop + y - 1];
        if (row?.kind !== "file") return { handled: true, render: false };
        this.choose(row.fileIndex);
      } else if (!this.fileWidth && y === 1) this.choose(this.selected + (x < this.width / 2 ? -1 : 1));
      this.takeFocus();
    }
    return { handled: true };
  }

  private counts(): string {
    const theme = drawerPalette(this.getTheme());
    // Prefer the worktree view for totals; a staged-version row must not double-count a file.
    const workPaths = new Set(this.changes.filter((item) => item.id.startsWith("work:")).map((item) => item.path));
    const changes = this.changes.filter((item) => !item.id.startsWith("index:") || !workPaths.has(item.path));
    const added = changes.reduce((n, item) => n + item.added, 0);
    const removed = changes.reduce((n, item) => n + item.removed, 0);
    return `${theme.fg("toolDiffAdded", `+${added}`)} ${theme.fg("toolDiffRemoved", `−${removed}`)}${changes.some((c) => c.limited) ? theme.fg("dim", " *") : ""}`;
  }

  private heightLimit(width: number): number {
    const rows = Math.max(0, this.tui.terminal.rows);
    const normal = Math.floor(rows / 2);
    if (width < 1) return 0;
    const tail = componentsAfter(this.tui.children ?? [], this.focusTarget ?? this);
    // Measure only the mounted dock after us, never the transcript or our own tree.
    // This includes wrapped/multiline prompts, completion menus, widgets and footer.
    // An unfamiliar/unmounted host keeps the old half-screen ceiling instead of guessing.
    const reserved = tail?.reduce((height, component) => height + component.render(width).length, 0);
    const ceiling = reserved === undefined ? normal
      : Math.max(0, rows - Math.max(Math.min(8, Math.ceil(rows / 2)), reserved + 2));
    // Content and hunk navigation never resize the drawer; only terminal/dock space does.
    return Math.min(normal, ceiling);
  }

  render(width: number): string[] {
    const maximum = this.heightLimit(width);
    if (maximum < 1 || width < 1) {
      this.width = this.height = this.bodyHeight = this.previewHeight = 0;
      this.autoOpenButton = undefined;
      if (this.focused) this.releaseFocus();
      return [];
    }
    this.framed = width >= 3 && maximum >= 3;
    const contentWidth = Math.max(0, width - (this.framed ? 2 : 0));
    const lines = this.renderContent(contentWidth, this.framed && maximum >= 6 ? maximum - 1 : 1);
    if (this.framed && lines.length === 1) lines.push(this.frameBorder(contentWidth));
    this.height = lines.length ? lines.length + (this.framed ? 1 : 0) : 0;
    if (!lines.length) return lines;
    const theme = drawerPalette(this.getTheme());
    const body = bodyBackgroundAnsi(this.getTheme());
    const side = body + theme.fg("borderMuted", "│");
    const rendered = lines.map((line, index) => {
      if (this.framed && index === lines.length - 1) return body + this.frameBorder(width) + TERMINAL_BACKGROUND;
      // Restore the shared surface after selection, diff highlights and truncation.
      const content = body + fit(line, contentWidth).replace(/\x1b\[(?:0|49)?m/g, (reset) => reset + body) + TERMINAL_BACKGROUND;
      return this.framed ? side + content + side + TERMINAL_BACKGROUND : content;
    });
    if (this.framed) rendered.unshift(body + this.frameBorder(width, true) + TERMINAL_BACKGROUND);
    return rendered;
  }

  private frameBorder(width: number, top = false): string {
    return drawerPalette(this.getTheme()).fg("borderMuted", width < 2 ? "─" : `${top ? "╭" : "╰"}${"─".repeat(width - 2)}${top ? "╮" : "╯"}`);
  }

  private header(width: number, summary: string): string {
    const toggle = `[auto open ${this.autoOpen ? "on" : "off"}]`;
    const label = `(tab to ${this.expanded ? "close" : "open"}) ${toggle}`;
    // Keep both controls together; reserve the longest state to avoid resize flicker.
    const reserved = "(tab to close) [auto open off]";
    if (width < visibleWidth(summary) + 2 + visibleWidth(reserved)) return truncateToWidth(summary, width);
    const start = width - visibleWidth(label);
    this.autoOpenButton = { start: width - visibleWidth(toggle), end: width };
    // Match Pi's model footer exactly, bypassing the drawer palette's contrast boost.
    return fit(summary, start - 2) + "  " + this.getTheme().fg("dim", label);
  }

  private renderContent(width: number, heightLimit: number): string[] {
    this.width = Math.max(0, width);
    const previousBodyHeight = this.bodyHeight;
    this.bodyHeight = 0;
    this.hasFooter = false;
    this.fileWidth = 0;
    this.autoOpenButton = undefined;
    if (width < 1 || (!this.expanded && !this.changes.length && !this.snapshot.error)) return [];
    const theme = drawerPalette(this.getTheme());
    const files = new Set(this.changes.map((c) => c.path)).size;
    const label = theme.bold(`${files} ${files === 1 ? "file" : "files"} changed`);
    const paused = this.snapshot.error ? " · paused" : "";
    const recentFiles = new Set(this.changes.filter((change) => change.recent).map((change) => change.path)).size;
    const recent = recentFiles ? theme.fg("mdListBullet", ` · ${recentFiles} since your message`) : "";
    const badge = `${theme.fg("muted", `${this.expanded ? "▾" : "▸"} ${label}${paused}`)}  ${this.counts()}${recent}`;
    const header = this.header(width, badge);
    this.height = heightLimit;
    // Keep the prompt usable in tiny terminals; expansion is retained across resizing.
    if (!this.expanded || this.height < 5) return [header];
    const result = [header];
    const selected = this.selection;
    if (this.snapshot.error || !selected) {
      const message = this.snapshot.error ?? "No uncommitted changes since tracking began.";
      this.hasFooter = true;
      result.push(fit(theme.fg("muted", ` ${safeText(message)}`), width));
      result.push(fit(theme.fg("dim", " /diff refresh to retry"), width));
      result.push(this.frameBorder(width));
      this.height = result.length;
      return result;
    }
    this.hasFooter = selected.limited;
    const bodyHeight = this.height - 2 - (this.hasFooter ? 1 : 0);
    this.bodyHeight = bodyHeight;
    if (bodyHeight !== previousBodyHeight) this.revealSelection();
    this.fileWidth = width + (this.framed ? 2 : 0) >= 90 ? Math.min(56, Math.floor(width * 0.4)) : 0;
    const previewWidth = width - (this.fileWidth ? this.fileWidth + 3 : 0);
    this.previewHeight = bodyHeight - 1;
    // Choose before clamping: the previous viewport may have a different height.
    const hunk = this.currentHunk(selected);
    const hunkRow = selected.hunks[hunk];
    const maximum = Math.max(0, selected.rows.length - this.previewHeight);
    if (this.offset > maximum) this.offsets.set(selected.id, maximum);
    // Explicit navigation must anchor against the NEW viewport, not its old clamp.
    // Wheel scrolling clears the anchor and remains free to move within a hunk.
    if (hunkRow !== undefined && this.activeHunks.has(selected.id)) {
      this.offsets.set(selected.id, Math.min(maximum, hunkRow));
    }
    const position = hunk < 0 ? "" : theme.fg("muted", "Hunk ")
      + theme.fg("accent", `${hunk + 1}/${selected.hunks.length}`) + theme.fg("dim", " (n/N) · ");
    const title = this.fileWidth ? `${safeText(selected.path)} · ${selected.state}`
      : `‹ ${safeText(selected.path)} ›  ${this.selected + 1}/${this.changes.length} · ${selected.state}`;
    const preview = [fit(position + theme.fg(selected.recent ? "mdListBullet" : "muted", title), previewWidth)];
    this.diffPreview.prepare(selected, this.getTheme());
    for (let i = 0; i < this.previewHeight; i++) {
      const index = this.offset + i;
      preview.push(selected.rows[index] ? this.diffPreview.renderRow(index, previewWidth, this.horizontal) : " ".repeat(previewWidth));
    }
    // Selection follows keyboard navigation, but independent mouse-wheel list scrolling is allowed.
    this.fileTop = Math.min(this.fileTop, Math.max(0, this.fileTree.rows.length - bodyHeight));
    if (this.fileWidth) {
      // Size both numeric columns across the whole list so scrolling cannot shift them.
      const addedWidth = Math.max(...this.changes.map(file => String(file.added).length)) + 1;
      const removedWidth = Math.max(...this.changes.map(file => String(file.removed).length)) + 1;
      const hasLimited = this.changes.some(file => file.limited);
      for (let i = 0; i < bodyHeight; i++) {
        const row = this.fileTree.rows[this.fileTop + i];
        let cell = " ".repeat(this.fileWidth);
        // Bound very deep indentation so names retain most of the column.
        const indent = " ".repeat(Math.min((row?.depth ?? 0) * 2, Math.floor(this.fileWidth / 6) * 2));
        if (row?.kind === "directory") {
          cell = fit(theme.fg("dim", `  ${indent}${safeText(row.name)}`), this.fileWidth);
        } else if (row?.kind === "file") {
          const file = this.changes[row.fileIndex]!;
          const active = file.id === selected.id;
          const stats = theme.fg("toolDiffAdded", `+${file.added}`.padStart(addedWidth))
            + " " + theme.fg("toolDiffRemoved", `−${file.removed}`.padStart(removedWidth))
            + (hasLimited ? theme.fg("dim", file.limited ? " *" : "  ") : "");
          const nameWidth = Math.max(0, this.fileWidth - visibleWidth(stats) - 3 - indent.length);
          const staged = file.id.startsWith("index:") ? "[index] " : "";
          const path = compactFilePath(row.name, Math.max(0, nameWidth - visibleWidth(staged)));
          const filename = file.recent ? theme.fg("mdListBullet", theme.bold(path.filename)) : theme.fg("text", path.filename);
          const name = theme.fg("dim", staged) + filename;
          const prefix = (active ? "› " : "  ") + indent;
          const spaces = " ".repeat(Math.max(1, this.fileWidth - visibleWidth(prefix + name + stats)));
          cell = fit(`${theme.fg(active ? "text" : "muted", prefix)}${name}${spaces}${stats}`, this.fileWidth);
          if (active) cell = theme.selected(cell);
        }
        result.push(fit(`${cell} ${theme.fg("borderMuted", "│")} ${preview[i] ?? ""}`, width));
      }
    } else result.push(...preview);
    if (this.hasFooter) result.push(fit(theme.fg("dim", " * limited preview"), width));
    result.push(this.frameBorder(width));
    return result;
  }

  revealSelection(): void {
    const capacity = Math.max(1, this.bodyHeight);
    const row = this.fileTree.fileRows[this.selected] ?? 0;
    if (row < this.fileTop) this.fileTop = row;
    else if (row >= this.fileTop + capacity) this.fileTop = row - capacity + 1;
  }
}
