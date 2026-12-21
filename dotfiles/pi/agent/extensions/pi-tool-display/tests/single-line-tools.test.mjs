import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { stripVTControlCharacters as plain } from "node:util";

// Exercise npm host components; PI_TEST_BINARY below additionally tests compiled installs.
// npm test --prefix injects a local prefix; do not mistake it for the global host.
const hostEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toLowerCase() !== "npm_config_prefix"));
const host = process.env.PI_PACKAGE_DIR ?? join(execFileSync("npm", ["root", "-g"], { encoding: "utf8", env: hostEnv }).trim(), "@earendil-works/pi-coding-agent");
const { createJiti } = await import(pathToFileURL(join(host, "node_modules/jiti/lib/jiti.mjs")));
const jiti = createJiti(import.meta.url, { alias: {
  "@earendil-works/pi-coding-agent": join(host, "dist/index.js"),
  "@earendil-works/pi-ai": join(host, "node_modules/@earendil-works/pi-ai"),
  "@earendil-works/pi-tui": join(host, "node_modules/@earendil-works/pi-tui"),
  typebox: join(host, "node_modules/typebox/build/index.mjs"),
} });
const hostAPI = await import(pathToFileURL(join(host, "dist/index.js")));
const { ToolExecutionComponent, initTheme } = hostAPI;
const { visibleWidth, getCapabilities, setCapabilities } = await import(pathToFileURL(join(host, "node_modules/@earendil-works/pi-tui/dist/index.js")));
const { registerToolDisplayOverrides } = await jiti.import(fileURLToPath(new URL("../src/tool-overrides.ts", import.meta.url)));
const exhash = await jiti.import(fileURLToPath(new URL("../../exhash-tools/index.ts", import.meta.url)), { default: true });
const config = JSON.parse(await readFile(new URL("../config.json", import.meta.url), "utf8"));
initTheme("dark");
const themeState = await import(pathToFileURL(join(host, "dist/modes/interactive/theme/theme.js")));

test("renderer registration never replaces execution or native metadata, and delegates unowned tools", async () => {
  const { tools, nativeTools, registered, resolveRenderers } = await toolsFor();
  assert.deepEqual([...registered.keys()].sort(), ["exhash_edit", "exhash_open", "exhash_read"]);
  for (const [name, native] of nativeTools) {
    assert.deepEqual(Object.keys(resolveRenderers(name)).sort(), ["renderCall", "renderResult", "renderShell"]);
    for (const key of Reflect.ownKeys(native).filter(key => !["renderCall", "renderResult", "renderShell"].includes(key))) {
      assert.equal(tools.get(name)[key], native[key], `${name}.${String(key)} must be untouched`);
    }
  }
  const fallback = { renderCall() {} };
  assert.equal(resolveRenderers("late_mcp_tool", fallback), fallback);
  const disabled = await toolsFor(false, { bash: false });
  assert.equal(disabled.resolveRenderers("bash", fallback), fallback);
  assert.equal(disabled.resolveRenderers("bash"), undefined);
});

test("older Pi fails clearly rather than silently replacing native tools", () => {
  assert.throws(() => registerToolDisplayOverrides({}, () => config), /registerToolRenderer.*Update Pi/);
});
async function toolsFor(exhashFirst = false, overrides = {}) {
  delete globalThis[Symbol.for("pi-tool-display.api.v1")];
  delete globalThis[Symbol.for("pi-tool-display.pendingDecorations.v1")];
  const nativeTools = new Map(["Read", "Edit", "Write", "Bash", "Grep", "Find", "Ls"].map(name => {
    const tool = hostAPI[`create${name}Tool`](process.cwd());
    return [tool.name, Object.freeze(tool)];
  }));
  const registered = new Map(), events = new Map(), resolvers = [];
  const pi = {
    registerTool(tool) {
      assert.ok(!nativeTools.has(tool.name), "built-in execution must never be overridden");
      registered.set(tool.name, tool);
    },
    registerToolRenderer(resolver) { resolvers.push(resolver); },
    registerCommand() {},
    on(name, fn) { events.set(name, [...events.get(name) ?? [], fn]); },
  };
  if (exhashFirst) exhash(pi);
  registerToolDisplayOverrides(pi, () => ({ ...config, registerToolOverrides: { ...config.registerToolOverrides, ...overrides } }));
  if (!exhashFirst) exhash(pi);
  const resolveRenderers = (name, fallback, i = 0) => i < resolvers.length
    ? resolvers[i](name, () => resolveRenderers(name, fallback, i + 1)) : fallback;
  // Compose view fixtures only; registration never changes native tool objects.
  // Every renderer must exist before reload rebuilds historical transcript rows.
  const tools = new Map([...nativeTools, ...registered].map(([name, tool]) => [name, { ...tool, ...resolveRenderers(name, tool) }]));
  return { tools, nativeTools, registered, resolveRenderers, events };
}

const payload = { content: [{ type: "text", text: "first result line\nsecond result line\nthird result line" }], details: {} };
const imagePayload = { content: [
  { type: "text", text: "Read image file [image/png]" },
  { type: "image", mimeType: "image/png", data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jLRsAAAAASUVORK5CYII=" },
], details: {} };
const argsFor = name => name === "bash" ? { command: "printf '界👩‍💻'\necho done", timeout: 5 }
  : name === "grep" ? { pattern: "needle", path: "src" }
  : name === "find" ? { pattern: "**/*.ts", path: "src" }
  : { path: `src/${"long-directory/".repeat(12)}界👩‍💻.ts`, content: "new line\nnext line\n", edits: [{ oldText: "old", newText: "new" }], commands: [] };
function component(tool, args = argsFor(tool.name), cwd = process.cwd()) {
  return new ToolExecutionComponent(tool.name, `${tool.name}-test`, args, { showImages: false }, tool, { requestRender() {} }, cwd);
}
function oneLine(row, width) {
  const lines = row.render(width);
  assert.equal(lines.length, 2, JSON.stringify(lines.map(plain))); // Native inter-message spacer + one content row.
  assert.equal(lines[0], "");
  assert.ok(visibleWidth(lines[1]) <= width);
  return plain(lines[1]);
}
function assertSurface(row, width, token) {
  const background = themeState.theme.getBgAnsi(token);
  for (const line of row.render(width).slice(1)) {
    assert.ok(line.startsWith(background), `${token}: ${JSON.stringify(line)}`);
    assert.equal(visibleWidth(line), width, "background covers the full row");
  }
}

for (const exhashFirst of [false, true]) test(`all coding tools collapse to one row in either extension load order (${exhashFirst})`, async () => {
  const { tools } = await toolsFor(exhashFirst);
  assert.equal(tools.size, 10);
  for (const tool of tools.values()) {
    const row = component(tool);
    for (const width of [1, 2, 12, 40, 100]) oneLine(row, width);
    const label = tool.name === "bash" ? "$" : tool.name.replace("_", " ");
    assert.ok(oneLine(row, 100).startsWith(label), `${tool.name}: ${JSON.stringify(oneLine(row, 100))}`);
    assertSurface(row, 100, "toolPendingBg");
    row.setArgsComplete(); row.markExecutionStarted();
    row.updateResult(payload, true);
    for (const width of [1, 2, 12, 40, 100]) oneLine(row, width);
    assert.ok(oneLine(row, 100).startsWith(label));
    assertSurface(row, 100, "toolPendingBg");
    row.updateResult(payload);
    for (const width of [1, 2, 12, 40, 100]) oneLine(row, width);
    assertSurface(row, 100, "toolSuccessBg");
    row.setExpanded(true);
    assert.ok(row.render(100).length > 2, `${tool.name} must reveal details, even in hidden output mode`);
    assert.match(row.render(100).map(plain).join("\n"), /first result line|new line/);
    assertSurface(row, 100, "toolSuccessBg");
    row.setExpanded(false);
    oneLine(row, 40);
    row.updateResult({ ...payload, content: [{ type: "text", text: "Failure message\nDetails and recovery steps" }], isError: true });
    assert.ok(oneLine(row, 100).startsWith(label));
    assert.doesNotMatch(oneLine(row, 100), /✗|Failure message|output hidden/);
    assertSurface(row, 100, "toolErrorBg");
    row.setExpanded(true);
    assert.match(row.render(100).map(plain).join("\n"), /Details and recovery steps/);
    assertSurface(row, 100, "toolErrorBg");
    row.setExpanded(false);
    oneLine(row, 20);
  }
});

test("failures use the native red background without changing labels or execution/results", async () => {
  const { tools } = await toolsFor();
  const { singleLineTool } = await jiti.import(fileURLToPath(new URL("../src/single-line-tools.ts", import.meta.url)));
  const tool = tools.get("edit");
  const error = { content: [{ type: "text", text: "No match\nTry reading again" }], details: { untouched: true }, isError: true };
  const before = structuredClone(error);
  const row = component(tool, { path: "short.ts", edits: [] });
  row.updateResult(error);
  assert.match(oneLine(row, 100), /^edit short\.ts/);
  assert.doesNotMatch(oneLine(row, 100), /✗|No match|Try reading/);
  assertSurface(row, 100, "toolErrorBg");
  const bash = component(tools.get("bash"), { command: "npm test --prefix pi-tool-display", timeout: 120 });
  bash.updateResult({ content: [{ type: "text", text: "> pi-tool-display@0.4.0 test\nFailure detail" }], details: {}, isError: true });
  assert.equal(oneLine(bash, 100).trimEnd(), "$ npm test --prefix pi-tool-display (timeout 120s)");
  assertSurface(bash, 100, "toolErrorBg");
  assert.deepEqual(error, before);
  const custom = { name: "custom", parameters: {}, execute: async () => payload };
  const decorated = singleLineTool(custom);
  assert.equal(singleLineTool(decorated), decorated, "decoration is idempotent");
  assert.equal(decorated.execute, custom.execute);
  assert.equal(decorated.parameters, custom.parameters);
  assert.equal(await decorated.execute(), payload);
});

test("write overwrite diffs remain available after a collapsed result and later agent turns", async t => {
  const { tools, events } = await toolsFor();
  const dir = await mkdtemp(join(tmpdir(), "pi-single-line-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "sample.txt");
  await writeFile(path, "old sentinel\n");
  const tool = tools.get("write"), args = { path, content: "new sentinel\n" };
  const row = component(tool, args, dir);
  row.setArgsComplete(); row.markExecutionStarted();
  for (const fn of events.get("tool_call") ?? []) {
    assert.equal(await fn({ toolName: "write", toolCallId: "write-test", input: args }, { cwd: dir, mode: "tui" }), undefined);
  }
  const result = await tool.execute("write-test", args, undefined, undefined, { cwd: dir });
  row.updateResult(result);
  oneLine(row, 80);
  for (const fn of events.get("before_agent_start") ?? []) await fn();
  row.setExpanded(true);
  const expanded = row.render(100).map(plain).join("\n");
  assert.match(expanded, /old sentinel/);
  assert.match(expanded, /new sentinel/);
  assert.equal(await readFile(path, "utf8"), args.content);
});

test("tool images follow expansion without changing attachments or the image preference", async t => {
  const { tools } = await toolsFor();
  const saved = getCapabilities();
  t.after(() => setCapabilities(saved));
  const { patchCollapsedToolImages } = await jiti.import(fileURLToPath(new URL("../src/collapsed-tool-images.ts", import.meta.url)));
  patchCollapsedToolImages();
  const patched = ToolExecutionComponent.prototype.updateDisplay;
  patchCollapsedToolImages();
  assert.equal(ToolExecutionComponent.prototype.updateDisplay, patched, "reload must not stack wrappers");
  for (const protocol of ["kitty", "iterm2"]) {
    setCapabilities({ ...saved, images: protocol });
    const row = new ToolExecutionComponent("read", "picture", { path: "picture.png" }, { showImages: true }, tools.get("read"), { requestRender() {} }, process.cwd());
    const before = structuredClone(imagePayload);
    const graphic = () => /\x1b(?:_G|\]1337;File=)/.test(row.render(80).join("\n"));
    row.updateResult(imagePayload, true);
    oneLine(row, 80); assert.equal(graphic(), false);
    row.updateResult(imagePayload);
    oneLine(row, 80); assert.equal(graphic(), false);
    row.setExpanded(true);
    assert.equal(graphic(), true, protocol);
    row.setExpanded(false); row.invalidate(); row.setImageWidthCells(20);
    oneLine(row, 80); assert.equal(graphic(), false);
    row.setExpanded(true);
    assert.equal(graphic(), true, "collapse must preserve the image preference");
    row.setShowImages(false);
    assert.equal(graphic(), false);
    row.setExpanded(false); row.setExpanded(true);
    assert.equal(graphic(), false, "expansion must respect globally disabled images");
    row.setExpanded(false); row.setShowImages(true);
    oneLine(row, 80); assert.equal(graphic(), false);
    row.setExpanded(true);
    assert.equal(graphic(), true);
    assert.deepEqual(imagePayload, before, "model-facing attachment data must remain identical");
  }
});

// Optional coverage for compiled Pi installs, which cannot be imported as npm modules.
test("installed Pi binary renders historical tools compactly before lifecycle hooks", { skip: !process.env.PI_TEST_BINARY }, async t => {
  const dir = await mkdtemp(join(tmpdir(), "pi-compact-binary-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const report = join(dir, "report.json"), extension = join(dir, "check.ts");
  const overridesPath = fileURLToPath(new URL("../src/tool-overrides.ts", import.meta.url));
  const exhashPath = fileURLToPath(new URL("../../exhash-tools/index.ts", import.meta.url));
  await writeFile(extension, `
import { writeFileSync } from "node:fs";
import { ToolExecutionComponent, initTheme, createReadTool, createEditTool, createWriteTool, createBashTool, createGrepTool, createFindTool, createLsTool } from "@earendil-works/pi-coding-agent";
import { registerToolDisplayOverrides } from ${JSON.stringify(overridesPath)};
import exhash from ${JSON.stringify(exhashPath)};
import { patchCollapsedToolImages } from ${JSON.stringify(fileURLToPath(new URL("../src/collapsed-tool-images.ts", import.meta.url)))};
import { getCapabilities, setCapabilities } from "@earendil-works/pi-tui";
export default async function(pi) {
  try {
    initTheme("dark");
    patchCollapsedToolImages();
    const tools = [createReadTool, createEditTool, createWriteTool, createBashTool, createGrepTool, createFindTool, createLsTool].map(create => create(${JSON.stringify(dir)}));
    const registered = [], resolvers = [];
    const proxy = { ...pi,
      registerTool(tool) { registered.push(tool.name); tools.push(tool); pi.registerTool(tool); },
      registerToolRenderer(resolver) { resolvers.push(resolver); pi.registerToolRenderer(resolver); },
    };
    exhash(proxy);
    registerToolDisplayOverrides(proxy, () => (${JSON.stringify(config)}));
    for (const tool of tools) {
      const resolve = (i = 0) => i < resolvers.length ? resolvers[i](tool.name, () => resolve(i + 1)) : tool;
      Object.assign(tool, resolve()); // Presentation fixture only; Pi owns the original native tools.
    }
    const rows = tools.map(tool => {
      const args = { path: "file.ts", pattern: "needle", command: "echo hello", content: "new content\\n", edits: [], commands: [] };
      const row = new ToolExecutionComponent(tool.name, tool.name, args, { showImages: false }, tool, { requestRender() {} }, ${JSON.stringify(dir)});
      row.updateResult({ content: [{ type: "text", text: "first line\\nsecond line" }], details: {} });
      const collapsed = row.render(80).length;
      const successLine = row.render(80)[1];
      row.setExpanded(true);
      const expanded = row.render(80).length;
      row.setExpanded(false);
      row.updateResult({ content: [{ type: "text", text: "failure\\nrecovery" }], details: {}, isError: true });
      return { name: tool.name, collapsed, expanded, error: row.render(80).length, successLine, errorLine: row.render(80)[1] };
    });
    const images = [];
    const graphic = row => row.render(80).some(line => line.includes(String.fromCharCode(27) + "_G") || line.includes(String.fromCharCode(27) + "]1337;File="));
    const capabilities = getCapabilities();
    for (const protocol of ["kitty", "iterm2"]) {
      setCapabilities({ ...capabilities, images: protocol });
      const tool = tools.find(tool => tool.name === "read");
      const row = new ToolExecutionComponent("read", "picture", { path: "picture.png" }, { showImages: true }, tool, { requestRender() {} }, ${JSON.stringify(dir)});
      row.updateResult(${JSON.stringify(imagePayload)});
      const collapsed = row.render(80).length, collapsedGraphic = graphic(row);
      row.setExpanded(true);
      const expandedGraphic = graphic(row);
      row.setExpanded(false); row.invalidate();
      const recollapsed = row.render(80).length;
      row.setShowImages(false); row.setExpanded(true);
      images.push({ protocol, collapsed, collapsedGraphic, expandedGraphic, recollapsed, hiddenSettingGraphic: graphic(row) });
    }
    setCapabilities(capabilities);
    const bash = tools.find(tool => tool.name === "bash");
    const context = { cwd: ${JSON.stringify(dir)}, model: { provider: "test-provider", id: "test-model" }, sessionManager: { getSessionId: () => "test-session", getSessionFile: () => undefined } };
    const result = await bash.execute("context-test", { command: ${JSON.stringify("printf 'provider=%s model=%s' \"$PI_PROVIDER\" \"$PI_MODEL\"")} }, undefined, undefined, context);
    writeFileSync(${JSON.stringify(report)}, JSON.stringify({ rows, images, registered, bashOutput: result.content[0].text, outputSchema: !!bash.outputSchema, constrainedSampling: bash.constrainedSampling }));
  } catch (error) { writeFileSync(${JSON.stringify(report)}, JSON.stringify({ error: String(error.stack ?? error) })); }
}
`);
  const output = execFileSync(process.env.PI_TEST_BINARY, ["--mode", "rpc", "--no-session", "--no-extensions", "-e", extension], {
    cwd: dir, input: "", encoding: "utf8", timeout: 30000,
    env: { ...process.env, PI_CODING_AGENT_DIR: join(dir, "agent") },
  });
  const result = JSON.parse(await readFile(report, "utf8").catch(error => { throw new Error(`${error}\n${output}`); }));
  assert.equal(result.error, undefined);
  assert.equal(result.rows.length, 10);
  assert.deepEqual(result.registered.sort(), ["exhash_edit", "exhash_open", "exhash_read"]);
  assert.equal(result.bashOutput, "provider=test-provider model=test-model");
  assert.equal(result.outputSchema, true);
  assert.deepEqual(result.constrainedSampling, { type: "json_schema", strict: "prefer" });
  for (const row of result.rows) {
    assert.equal(row.collapsed, 2, row.name);
    assert.ok(row.expanded > 2, row.name);
    assert.equal(row.error, 2, row.name);
    const background = line => line.match(/^\x1b\[48;[\d;]+m/)?.[0];
    assert.ok(background(row.successLine), row.name);
    assert.ok(background(row.errorLine), row.name);
    assert.notEqual(background(row.successLine), background(row.errorLine), row.name);
    assert.match(plain(row.errorLine), row.name === "bash" ? /^\$ / : new RegExp(`^${row.name.replace("_", " ")} `));
    assert.doesNotMatch(plain(row.errorLine), /✗|failure|recovery|output hidden/);
  }
  for (const images of result.images) {
    assert.equal(images.collapsed, 2, images.protocol);
    assert.equal(images.collapsedGraphic, false, images.protocol);
    assert.equal(images.expandedGraphic, true, images.protocol);
    assert.equal(images.recollapsed, 2, images.protocol);
    assert.equal(images.hiddenSettingGraphic, false, images.protocol);
  }
});
