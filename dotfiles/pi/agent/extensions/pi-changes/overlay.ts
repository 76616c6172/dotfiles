import type { Component, OverlayHandle, TUI } from "@earendil-works/pi-tui";
import type { ChangesDrawer } from "./view.ts";

/**
 * A lifecycle/focus owner mounted through setWidget, drawing no bottom content.
 * Keeping keyboard focus on this owner (not the overlay) lets Pi's fullscreen
 * renderer retain its native transcript shortcuts and wheel-outside behavior.
 * The overlay owns only presentation and pointer hit-testing. No layout patches.
 */
export class ChangesOverlay implements Component {
  private readonly drawer: ChangesDrawer;
  private readonly handle: OverlayHandle;
  private disposed = false;
  private readonly tui: TUI;
  private returnFocus: Component | null = null;

  constructor(tui: TUI, drawer: ChangesDrawer) {
    this.drawer = drawer;
    this.tui = tui;
    this.handle = tui.showOverlay(drawer, {
      anchor: "top-center",
      width: "100%",
      nonCapturing: true,
    });
    drawer.setFocusTarget(this);
  }

  get focused(): boolean { return this.drawer.focused; }
  set focused(value: boolean) {
    // A dialog opened above us may restore its saved focus after we are removed.
    // Redirect that stale reference instead of trapping input in a disposed owner.
    if (value && this.disposed) { this.tui.setFocus(this.returnFocus); return; }
    this.drawer.focused = value;
  }
  render(): string[] { return []; }
  invalidate(): void { this.drawer.invalidate(); }
  handleInput(data: string): void { this.drawer.handleInput(data); }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.returnFocus = this.drawer.focusReturnTarget;
    this.drawer.dispose();
    // This handle was created by showOverlay, not ui.custom. Remove exactly our
    // entry, even when a selector or another extension has an overlay above it.
    this.handle.hide();
    this.drawer.setFocusTarget(undefined);
  }
}
