import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'npm_config_prefix'));
const host = process.env.PI_PACKAGE_DIR ?? join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8', env }).trim(), '@earendil-works/pi-coding-agent');
const { createJiti } = await import(pathToFileURL(join(host, 'node_modules/jiti/lib/jiti.mjs')));
const jiti = createJiti(import.meta.url, { alias: { '@earendil-works/pi-tui': join(host, 'node_modules/@earendil-works/pi-tui') } });
const register = await jiti.import(fileURLToPath(new URL('../notify.ts', import.meta.url)), { default: true });

function capture(t, mode, tty, messages = []) {
  const events = new Map(), writes = [];
  register({ on: (name, fn) => events.set(name, fn) });
  const originalTTY = Object.getOwnPropertyDescriptor(process.stdout, 'isTTY');
  Object.defineProperty(process.stdout, 'isTTY', { configurable: true, value: tty });
  t.mock.method(process.stdout, 'write', value => { writes.push(value); return true; });
  t.after(() => {
    if (originalTTY) Object.defineProperty(process.stdout, 'isTTY', originalTTY);
    else delete process.stdout.isTTY;
  });
  const ctx = { mode, hasUI: true, sessionManager: { getBranch: () => messages.map(message => ({ type: 'message', message })) } };
  return { events, writes, settle: () => events.get('agent_settled')({ type: 'agent_settled' }, ctx) };
}

for (const mode of ['rpc', 'print', 'tui']) for (const tty of [false, true]) {
  if (mode === 'tui' && tty) continue;
  test(`no OSC in ${mode} mode with isTTY=${tty}`, t => {
    const { settle, writes } = capture(t, mode, tty, [{ role: 'assistant', content: 'Done' }]);
    settle(); assert.deepEqual(writes, []);
  });
}

test('only final settlement notifies, using the current session branch', t => {
  const messages = [{ role: 'assistant', content: 'Intermediate' }];
  const { events, settle, writes } = capture(t, 'tui', true, messages);
  assert.equal(events.has('agent_end'), false);
  assert.deepEqual(writes, []);
  messages.push({ role: 'assistant', content: [{ type: 'text', text: '**Done** [link](https://example.com)' }] });
  settle();
  assert.equal(writes.length, 1);
  assert.equal(writes[0], '\x1b]777;notify;π;Done link\x07');
});

test('notification payload cannot inject escapes, terminators, or OSC fields', t => {
  const { settle, writes } = capture(t, 'tui', true, [{ role: 'assistant', content: 'Done\x07 injected\x1b[31m red\x1b[0m;field\x9c\x1b\\\nnext\x00' }]);
  settle();
  assert.equal(writes.length, 1);
  assert.match(writes[0], /^\x1b\]777;notify;π;[^\x00-\x1f\x7f-\x9f;]*\x07$/);
  assert.match(writes[0], /Done/);
});

test('empty or malformed assistant text uses the ready notification', t => {
  const { settle, writes } = capture(t, 'tui', true, [{ role: 'assistant', content: [{ type: 'text', text: {} }, { type: 'thinking', thinking: 'private' }] }]);
  settle(); assert.equal(writes[0], '\x1b]777;notify;Ready for input;\x07');
});
