import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import type { ExtensionAPI, ExtensionContext, Theme } from "@earendil-works/pi-coding-agent";
import type { Component, TUI } from "@earendil-works/pi-tui";
import changesExtension from "../index.ts";
import type { ChangesDrawer } from "../view.ts";
import { GitChanges } from "../git.ts";

for (const renderer of ["regular", "fullscreen"] as const)
test(`extension is UI-only and cleans up ${renderer} lifecycle`, async () => {
  const base = await mkdtemp(join(tmpdir(), "pi-changes-lifecycle-"));
  const oldCache = process.env.XDG_CACHE_HOME;
  process.env.XDG_CACHE_HOME = join(base, "cache");
  const events = new Map<string, (event: unknown, ctx: ExtensionContext) => unknown>();
  const commands = new Map<string, { handler: (args: string, ctx: ExtensionContext) => Promise<void> }>();
  const shortcuts: string[] = [];
  // Only allowed APIs exist. Any context/tool/message interaction throws immediately.
  const api = new Proxy({
    on(name: string, handler: (event: unknown, ctx: ExtensionContext) => unknown) { events.set(name, handler); },
    registerCommand(name: string, options: { handler: (args: string, ctx: ExtensionContext) => Promise<void> }) { commands.set(name, options); },
    registerShortcut(key: string) { shortcuts.push(key); },
  }, { get(target, property) {
    if (!(property in target)) throw new Error(`Forbidden extension API: ${String(property)}`);
    return Reflect.get(target, property);
  } }) as unknown as ExtensionAPI;
  let widget: (Component & { dispose?(): void }) | undefined;
  let overlayDrawer: ChangesDrawer | undefined;
  const currentDrawer = () => (overlayDrawer ?? widget) as ChangesDrawer | undefined;
  let focused: Component | null = null;
  const inputListeners = new Set<(data: string) => unknown>();
  const tui = { mode: renderer, terminal: { rows: 40 }, requestRender() {}, getFocusedComponent: () => focused,
    addInputListener(listener: (data: string) => unknown) {
      inputListeners.add(listener); return () => { inputListeners.delete(listener); };
    },
    showOverlay(component: ChangesDrawer, options: { nonCapturing: boolean; anchor: string; width: string }) {
      assert.deepEqual(options, { anchor: "top-center", width: "100%", nonCapturing: true });
      assert.equal(overlayDrawer, undefined, "only one overlay per runtime");
      overlayDrawer = component;
      return { hide() { overlayDrawer = undefined; } };
    },
    setFocus(component: Component | null) { focused = component; } } as unknown as TUI;
  const theme = { fg: (_token: string, value: string) => value, bg: (_token: string, value: string) => value } as unknown as Theme;
  const root = join(base, "repo"); await mkdir(root);
  const git = (...args: string[]) => execFileSync("git", ["-C", root, ...args], { stdio: "ignore" });
  git("init", "-b", "main"); git("config", "user.name", "Test"); git("config", "user.email", "test@example.invalid");
  await writeFile(join(root, "file"), "initial\n"); git("add", "."); git("commit", "-qm", "initial");
  const branch: { type: string; message: { role: string; content: string; timestamp: number } }[] = [];
  const context = (mode: string, session: string) => ({
    mode, cwd: root, sessionManager: { getSessionId: () => session, getBranch: () => branch },
    ui: { theme, notify() {}, setWidget(_key: string, factory?: (tui: TUI) => Component) {
      widget?.dispose?.(); widget = factory?.(tui);
    } },
  }) as unknown as ExtensionContext;
  const emit = async (name: string, ctx: ExtensionContext) => { await events.get(name)?.({}, ctx); };
  const ctx = context("tui", "one");
  try {
    changesExtension(api);
    assert.deepEqual([...events.keys()], ["session_start", "session_shutdown", "tool_execution_end", "agent_end", "session_tree", "message_start"]);
    assert.deepEqual(shortcuts, ["ctrl+alt+d"]);
    for (const mode of ["rpc", "json", "print"]) {
      await emit("session_start", context(mode, "one"));
      assert.equal(widget, undefined);
      await assert.rejects(() => readdir(process.env.XDG_CACHE_HOME!));
    }
    await emit("session_start", ctx);
    assert.equal(widget, undefined);
    const firstMessage = { role: "user", content: "first request", timestamp: 1 };
    await events.get("message_start")?.({ message: firstMessage }, ctx);
    branch.push({ type: "message", message: firstMessage });
    await writeFile(join(root, "file"), "changed\n");
    await emit("tool_execution_end", ctx);
    for (let i = 0; i < 60 && !widget; i++) await delay(50);
    const drawer = currentDrawer();
    assert.equal(!!overlayDrawer, renderer === "fullscreen");
    assert.ok(drawer); assert.equal(drawer.expanded, true);
    assert.equal(inputListeners.size, 1);
    assert.equal(drawer.changes.length, 1);
    drawer.collapse();
    await commands.get("diff")!.handler("refresh", ctx);
    assert.equal(drawer.expanded, false, "unchanged Git refresh does not reopen");
    await writeFile(join(root, "file"), "changed again\n");
    await commands.get("diff")!.handler("refresh", ctx);
    assert.equal(drawer.expanded, true, "new Git diff reopens after manual collapse");
    assert.equal(focused, null, "automatic opening never takes focus");
    assert.deepEqual(drawer.changes[0]?.recent?.hunks, [0]);
    drawer.collapse();
    // Queue a prompt behind an in-flight refresh: it must capture fresh state, not be dropped.
    const refresh = commands.get("diff")!.handler("refresh", ctx);
    const message = { role: "user", content: "next request", timestamp: 2 };
    await events.get("message_start")?.({ message }, ctx); branch.push({ type: "message", message });
    await refresh;
    assert.equal(drawer.changes[0]?.recent, undefined, "reset publishes even when diff fingerprints are unchanged");
    assert.equal(drawer.expanded, false, "changing only recency doesn't auto-open");
    drawer.handleInput("a"); drawer.collapse();
    await writeFile(join(root, "file"), "stay minimized\n");
    await commands.get("diff")!.handler("refresh", ctx);
    assert.equal(drawer.expanded, false, "auto-open off survives real Git refreshes");
    assert.deepEqual(currentDrawer()!.changes[0]?.recent?.hunks, [0], "latest-message tracking is independent of auto-open");
    await events.get("message_start")?.({ message: { role: "assistant" } }, ctx);
    assert.deepEqual(currentDrawer()!.changes[0]?.recent?.hunks, [0], "assistant/tool iterations do not reset the user boundary");
    await commands.get("diff")!.handler("hide", ctx);
    assert.equal(widget, undefined);
    assert.equal(overlayDrawer, undefined);
    assert.equal(inputListeners.size, 0, "hiding restores native Tab");
    await commands.get("diff")!.handler("", ctx);
    assert.ok(widget); assert.equal(currentDrawer()?.expanded, true);
    assert.equal(inputListeners.size, 1, "remount installs exactly one Tab listener");
    currentDrawer()!.collapse();
    await writeFile(join(root, "file"), "new edit after remount\n");
    await commands.get("diff")!.handler("refresh", ctx);
    assert.equal(currentDrawer()?.expanded, true, "manual remount still auto-opens future diffs");
    await emit("session_shutdown", ctx);
    assert.equal(inputListeners.size, 0, "shutdown removes Tab routing");
    assert.equal(widget, undefined);
    assert.equal(overlayDrawer, undefined);
    await emit("session_start", ctx);
    assert.equal(currentDrawer()?.changes.length, 1);
    assert.deepEqual(currentDrawer()?.changes[0]?.recent?.hunks, [0], "reload restores the current prompt checkpoint");
    branch.pop();
    await emit("session_tree", ctx);
    assert.equal(currentDrawer()?.changes[0]?.recent, undefined, "another conversation branch cannot inherit a misleading checkpoint");
    const third = { role: "user", content: "third request", timestamp: 3 };
    await events.get("message_start")?.({ message: third }, ctx); branch.push({ type: "message", message: third });
    await writeFile(join(root, "file"), "edit before failed checkpoint\n");
    await commands.get("diff")!.handler("refresh", ctx);
    assert.ok(currentDrawer()?.changes[0]?.recent);
    const originalRefresh = GitChanges.prototype.refresh;
    GitChanges.prototype.refresh = async function () { throw new Error("checkpoint unavailable"); };
    try {
      await commands.get("diff")!.handler("refresh", ctx);
      assert.ok(currentDrawer()?.changes[0]?.recent, "a failed poll retains the last known annotations");
      await events.get("message_start")?.({ message: { role: "user", content: "fourth request", timestamp: 4 } }, ctx);
      assert.equal(currentDrawer()?.changes[0]?.recent, undefined, "failed capture clears the old prompt's highlight");
    } finally { GitChanges.prototype.refresh = originalRefresh; }
    await commands.get("diff")!.handler("refresh", ctx);
    assert.equal(currentDrawer()?.changes[0]?.recent, undefined, "a later poll cannot pretend to reconstruct the failed boundary");
    const next = context("tui", "two");
    await emit("session_shutdown", ctx); await emit("session_start", next);
    assert.equal(widget, undefined); // The edit predates this new session.
    await emit("session_shutdown", next);
    await writeFile(join(root, "file"), "after shutdown\n");
    await emit("tool_execution_end", next); await delay(200);
    assert.equal(widget, undefined);
    assert.equal(overlayDrawer, undefined);
  } finally {
    await emit("session_shutdown", ctx);
    if (oldCache === undefined) delete process.env.XDG_CACHE_HOME;
    else process.env.XDG_CACHE_HOME = oldCache;
    await rm(base, { recursive: true, force: true });
  }
});
