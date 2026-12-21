import { createHash } from "node:crypto";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { GitChanges, type ChangesSnapshot } from "./git.ts";
import { ChangesDrawer } from "./view.ts";
import { ChangesOverlay } from "./overlay.ts";

const WIDGET = "pi-changes";

// Stable across reloads without storing prompt text or image data in the cache.
function messageKey(message: { timestamp: number; content: string | { type: string; text?: string }[] }): string {
  const text = typeof message.content === "string" ? message.content
    : message.content.map((part) => part.type === "text" ? part.text : `[${part.type}]`);
  return createHash("sha256").update(JSON.stringify([message.timestamp, text])).digest("hex");
}

class ChangesController {
  private readonly ctx: ExtensionContext;
  private tracker?: GitChanges;
  private drawer?: ChangesDrawer;
  private poll?: ReturnType<typeof setInterval>;
  private debounce?: ReturnType<typeof setTimeout>;
  private stopped = false;
  private refreshing = Promise.resolve();
  private pending = 0;
  private again = false;
  private hidden = false;
  private signature = "";
  private last: ChangesSnapshot = { changes: [], started: "" };
  private initialization?: Promise<void>;
  private opening?: Promise<void>;

  constructor(ctx: ExtensionContext) { this.ctx = ctx; }

  async start(): Promise<void> {
    this.initialization = this.initialize();
    await this.initialization;
    if (!this.stopped && !this.poll) {
      // Polling Git's ignore-aware status avoids a recursive watcher over node_modules,
      // generated trees and symlinked dotfiles. Tool completions refresh sooner.
      this.poll = setInterval(() => this.request(), 2000);
      this.poll.unref();
    }
  }
  private async initialize(): Promise<void> {
    try {
      const tracker = await GitChanges.open(this.ctx.cwd, this.ctx.sessionManager.getSessionId());
      if (this.stopped) { tracker?.dispose(); return; }
      this.tracker = tracker;
      if (tracker) {
        if (tracker.recentMessage !== this.branchMessage()) await tracker.forgetRecent();
        await this.refresh();
      }
    } catch (error) {
      if (!this.stopped) this.showError(error);
    }
  }
  request(): void {
    if (this.stopped || !this.tracker) return;
    if (this.pending) { this.again = true; return; }
    if (this.debounce) return;
    this.debounce = setTimeout(() => {
      this.debounce = undefined;
      void this.refresh();
    }, 150);
    this.debounce.unref();
  }
  private mount(autoOpen = true): void {
    if (this.drawer || this.hidden || this.stopped) return;
    this.ctx.ui.setWidget(WIDGET, (tui) => {
      this.drawer = new ChangesDrawer(tui, () => this.ctx.ui.theme, () => this.request(), autoOpen);
      this.drawer.update(this.last);
      return tui.mode === "fullscreen" ? new ChangesOverlay(tui, this.drawer) : this.drawer;
    }, { placement: "aboveEditor" });
  }
  private publish(snapshot: ChangesSnapshot): void {
    const signature = JSON.stringify([snapshot.error, snapshot.changes.map((change) => [change.id, change.state, change.fingerprint])]);
    // Annotations are immutable and cached: don't serialize thousands of spans on every poll.
    const recencyChanged = snapshot.changes.some((change, index) => change.recent !== this.last.changes[index]?.recent);
    this.last = snapshot;
    if (!snapshot.changes.length && !snapshot.error && !this.drawer) return;
    this.mount();
    if (signature !== this.signature || recencyChanged) {
      this.signature = signature;
      this.drawer?.update(snapshot);
    }
  }
  private showError(error: unknown, clearRecent = false): void {
    const message = error instanceof Error && !("cmd" in error) ? error.message : "Git refresh failed; retrying automatically";
    const changes = clearRecent ? this.last.changes.map((change) => ({ ...change, recent: undefined })) : this.last.changes;
    this.publish({ ...this.last, changes, error: message });
  }
  private refresh(message?: string, syncBranch = false): Promise<void> {
    if (this.stopped || !this.tracker) return Promise.resolve();
    // Polls coalesce in request(); explicit refreshes and prompt boundaries queue.
    // Never drop a prompt because a slow Git scan is already in flight.
    this.pending++;
    const run = () => this.stopped ? undefined : this.runRefresh(message, syncBranch);
    const queued = this.refreshing.then(run, run);
    this.refreshing = queued.finally(() => {
      this.pending--;
      if (!this.pending && this.again && !this.stopped) { this.again = false; this.request(); }
    });
    return this.refreshing;
  }
  private async runRefresh(message?: string, syncBranch = false): Promise<void> {
    try {
      if (syncBranch && this.tracker!.recentMessage !== this.branchMessage()) await this.tracker!.forgetRecent();
      const snapshot = await this.tracker!.refresh(message);
      if (!this.stopped) this.publish(snapshot);
    } catch (error) {
      if (message !== undefined && !this.stopped) {
        // Never keep the PREVIOUS message's highlights if this checkpoint failed.
        await this.tracker?.forgetRecent().catch(() => {});
      }
      if (!this.stopped) this.showError(error, message !== undefined);
    }
  }
  private branchMessage(): string | undefined {
    const entry = this.ctx.sessionManager.getBranch().findLast((entry) => entry.type === "message" && entry.message.role === "user");
    return entry?.type === "message" && entry.message.role === "user" ? messageKey(entry.message) : undefined;
  }
  async syncBranch(): Promise<void> {
    await this.initialization;
    await this.refresh(undefined, true);
  }
  async beginMessage(message: string): Promise<void> {
    await this.initialization;
    await this.refresh(message);
  }
  async command(argument: string): Promise<void> {
    await this.initialization;
    if (this.stopped) return;
    if (argument === "hide") {
      this.hidden = true;
      this.ctx.ui.setWidget(WIDGET, undefined);
      this.drawer = undefined;
      return;
    }
    if (argument && argument !== "refresh") {
      this.ctx.ui.notify("/diff · /diff refresh · /diff hide", "info");
      return;
    }
    if (!this.tracker) {
      this.opening ??= this.initialize().finally(() => { this.opening = undefined; });
      await this.opening;
      if (this.stopped) return;
      if (!this.tracker && !this.last.error) {
        this.ctx.ui.notify("Changes needs a Git working tree.", "info");
        return;
      }
    }
    this.hidden = false;
    this.mount(false);
    if (argument === "refresh") await this.refresh();
    else this.drawer?.toggle();
  }
  dispose(): void {
    if (this.stopped) return;
    this.stopped = true;
    clearInterval(this.poll);
    clearTimeout(this.debounce);
    this.tracker?.dispose();
    // setWidget disposes the mounted owner, including its overlay and focus.
    this.ctx.ui.setWidget(WIDGET, undefined);
    this.drawer = undefined;
  }
}

export default function changesExtension(pi: ExtensionAPI): void {
  let controller: ChangesController | undefined;
  pi.on("session_start", async (_event, ctx) => {
    controller?.dispose();
    controller = undefined;
    if (ctx.mode !== "tui") return;
    controller = new ChangesController(ctx);
    await controller.start();
  });
  pi.on("session_shutdown", () => { controller?.dispose(); controller = undefined; });
  // Notification-only hooks. No tool registration, result transforms or context hooks.
  pi.on("tool_execution_end", () => { controller?.request(); });
  pi.on("agent_end", () => { controller?.request(); });
  pi.on("session_tree", async () => { await controller?.syncBranch(); });
  pi.on("message_start", async (event) => {
    if (event.message.role === "user") await controller?.beginMessage(messageKey(event.message));
  });
  pi.registerCommand("diff", {
    description: "Toggle the session changes drawer (refresh / hide)",
    handler: async (args, ctx) => {
      if (ctx.mode !== "tui") return;
      await controller?.command(args.trim());
    },
  });
  pi.registerShortcut("ctrl+alt+d", {
    description: "Toggle session changes",
    handler: async () => { await controller?.command(""); },
  });
}
