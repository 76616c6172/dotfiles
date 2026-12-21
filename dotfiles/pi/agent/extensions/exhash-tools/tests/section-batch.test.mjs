import assert from 'node:assert/strict';
import { test } from 'node:test';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { openDocument, runEngine } from '../backend.mjs';

const files = [{ id: '0', name: 'test.md', text: '# First\none\n# Second\ntwo\n# Third\nthree\n' }];
const ranges = [{ offset: 5, limit: 2 }, { offset: 1, limit: 2 }, { offset: 5, limit: 2 }];
const tokensIn = text => [...text.matchAll(/^\s*(\S+\.\|\S+)/gm)].map(match => match[1]);
async function fixture(t, text = files[0].text, name = 'doc.md') {
  const dir = await mkdtemp(join(tmpdir(), 'pi-exhash-batch-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, name); await writeFile(path, text);
  return { dir, path };
}

test('batched pages equal independent reads in caller order, including duplicates', async () => {
  const { pages } = await runEngine({ action: 'read-batch', files, ranges });
  for (let i = 0; i < ranges.length; i++) {
    assert.deepEqual(pages[i], await runEngine({ action: 'read', files, ...ranges[i] }));
  }
});

test('opening ten sections uses two isolated workers, not eleven', async t => {
  const f = await fixture(t, Array.from({ length: 10 }, (_, i) => `# Section ${i}\nbody ${i}\n`).join(''));
  const outline = await openDocument({ path: f.path }, f.dir);
  const tokens = tokensIn(outline.text); assert.equal(tokens.length, 10);
  const spawn = childProcess.spawn;
  let workers = 0;
  t.mock.method(childProcess, 'spawn', (command, args, options) => {
    if (args.some(arg => String(arg).endsWith('runner.mjs'))) workers++;
    return spawn(command, args, options);
  });
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  const result = await openDocument({ path: f.path, tokens: [...tokens].reverse() }, f.dir);
  assert.equal(workers, 2);
  assert.deepEqual([...result.text.matchAll(/^# (.+)$/gm)].map(m => m[1]), [...tokens].reverse());
  for (let i = 0; i < 10; i++) assert.match(result.text, new RegExp(`\\d+\\|..\\|body ${i}`));
});

test('validates all section tokens and count, including a stale final token', async t => {
  const f = await fixture(t);
  const tokens = tokensIn((await openDocument({ path: f.path }, f.dir)).text);
  await assert.rejects(openDocument({ path: f.path, tokens: [tokens[0], 'invalid'] }, f.dir), /Stale or invalid/);
  await assert.rejects(openDocument({ path: f.path, tokens: [] }, f.dir), /1–20/);
  await assert.rejects(openDocument({ path: f.path, tokens: Array(21).fill(tokens[0]) }, f.dir), /1–20/);
  await writeFile(f.path, files[0].text.replace('# Third', '# Changed'));
  await assert.rejects(openDocument({ path: f.path, tokens }, f.dir), /Stale or invalid/);
});

test('notebook cell pages preserve the same addressed source', async t => {
  const f = await fixture(t, JSON.stringify({ cells: [{ id: 'md-cell', cell_type: 'markdown', metadata: {}, source: files[0].text.split(/(?<=\n)/) }], metadata: {}, nbformat: 4, nbformat_minor: 5 }), 'test.ipynb');
  const params = { path: f.path, cell: 'md-cell' };
  const tokens = tokensIn((await openDocument(params, f.dir)).text);
  const combined = await openDocument({ ...params, tokens: [tokens[2], tokens[0]] }, f.dir);
  const separate = await Promise.all([tokens[2], tokens[0]].map(token => openDocument({ ...params, tokens: [token] }, f.dir)));
  assert.equal(combined.text, separate.map(r => r.text).join('\n\n'));
});

test('large sections retain full reports and continuation hints', async t => {
  const f = await fixture(t, '# Large\n' + 'body\n'.repeat(2100));
  const tokens = tokensIn((await openDocument({ path: f.path }, f.dir)).text);
  const result = await openDocument({ path: f.path, tokens }, f.dir);
  t.after(() => result.fullOutputPath && rm(dirname(result.fullOutputPath), { recursive: true, force: true }));
  const full = result.fullOutputPath ? await readFile(result.fullOutputPath, 'utf8') : result.text;
  assert.match(full, /Section continues; use exhash_read offset=2001/);
  assert.match(full, /2000\|..\|body/);
  assert.doesNotMatch(full, /2001\|..\|body/);
});

test('batched errors, cancellation, and timeout never modify sources', async t => {
  const f = await fixture(t);
  const request = { action: 'read-batch', files, ranges };
  const notebook = [{ id: '0', name: 'empty.ipynb', text: JSON.stringify({ cells: [], metadata: {}, nbformat: 4, nbformat_minor: 5 }) }];
  await assert.rejects(runEngine({ ...request, files: notebook, cell: 'missing' }), /No notebook cell/);
  await assert.rejects(runEngine({ ...request, ranges: [] }), /Invalid section read batch/);
  await assert.rejects(runEngine(request, undefined, { timeoutMs: 1 }), /exceeded/);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20);
  try { await assert.rejects(runEngine(request, controller.signal), /aborted/); }
  finally { clearTimeout(timer); }
  assert.equal(await readFile(f.path, 'utf8'), files[0].text);
});
