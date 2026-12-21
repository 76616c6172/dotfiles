import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm, mkdir, symlink, lstat, stat, chmod, readdir, cp } from 'node:fs/promises';
import { tmpdir, homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readText, editText, openDocument, commandFields, resolvePath, resolveNodeRuntime, runEngine, commitChanges } from '../backend.mjs';

const queues = new Map();
async function queue(path, fn) {
  const prior = queues.get(path) ?? Promise.resolve();
  const next = prior.catch(() => {}).then(fn);
  queues.set(path, next);
  try { return await next; } finally { if (queues.get(path) === next) queues.delete(path); }
}
async function fixture(t, initial = 'alpha\nbeta\ngamma\n') {
  const dir = await mkdtemp(join(tmpdir(), 'pi-exhash-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'file.txt'); await writeFile(path, initial);
  const read = args => readText({ path, ...args }, dir);
  const edit = (commands, args = {}, signal) => editText({ path, commands, ...args }, dir, signal, queue);
  const addresses = async () => (await read()).text.split('\n').filter(l => /^\d+\|/.test(l)).map(l => l.split('|').slice(0, 2).join('|') + '|');
  return { dir, path, read, edit, addresses, bytes: () => readFile(path), text: () => readFile(path, 'utf8') };
}
async function discardOutput(result) { if (result.fullOutputPath) await rm(resolve(result.fullOutputPath, '..'), { recursive: true, force: true }); }

test('bundled artifact checksum matches provenance manifest', async () => {
  const root = new URL('../', import.meta.url);
  const manifest = JSON.parse(await readFile(new URL('engine.json', root), 'utf8'));
  assert.equal(createHash('sha256').update(await readFile(new URL('engine.wasm.gz', root))).digest('hex'), manifest.sha256);
  for (const [path, key] of [['engine/Cargo.lock', 'cargoLockSha256'], ['engine/Cargo.toml', 'cargoTomlSha256'], ['engine/src/main.rs', 'adapterSha256']]) {
    assert.equal(createHash('sha256').update(await readFile(new URL(path, root))).digest('hex'), manifest[key], `${path} changed; rebuild the bundled artifact`);
  }
  assert.equal(manifest.upstreamCommit, '47dd5b49ad6ce77279062229e4138b2b905f906c');
});
test('paths expand home and @ without requiring a shell', () => {
  assert.equal(resolvePath(tmpdir(), '~/x'), join(homedir(), 'x'));
  assert.equal(resolvePath(tmpdir(), '@x'), join(tmpdir(), 'x'));
});

test('resolves a real Node worker when the host executable is not Node', async () => {
  const runtime = await resolveNodeRuntime({ execPath: process.execPath, env: { ...process.env, PI_EXHASH_NODE: '' } });
  assert.ok(Number(runtime.version.split('.')[0]) >= 22);
  assert.ok(runtime.execPath);
});
test('reports actionable error for explicit unsupported Node runtime', async () => {
  await assert.rejects(resolveNodeRuntime({ execPath: '/bin/false', env: { PI_EXHASH_NODE: '/bin/false' } }), /requires Node 22\+.*PI_EXHASH_NODE/s);
});
test('schema adapter rejects command injection, obsolete hashes, unused fields and implicit unverified edits', () => {
  for (const address of ['1|Py|cINJECTED', '1|0000|', 'file:1|Py|', '%', '$', '1']) assert.throws(() => commandFields({ address, op: 'delete' }));
  assert.throws(() => commandFields({ address: '1|Py|', op: 'delete', text: 'ignored' }), /not valid/);
  assert.throws(() => commandFields({ address: '1|Py|', op: 'copy', destination: '2|Py|', where: 'x' }), /cannot wrap/);
  assert.deepEqual(commandFields({ address: '%', op: 'delete' }, true), ['%', 'd']);
  assert.deepEqual(commandFields({ address: '1,2', op: 'print' }), ['1,2', 'p']);
  assert.deepEqual(commandFields({ address: '1|Py|', op: 'delete', where: 'TODO', invert: true }), ['1|Py|', 'v', 'TODO', ['d']]);
});
test('hash read, paginated read and regex search', async t => {
  const f = await fixture(t);
  const all = await f.read(); assert.match(all.text, /^1\|[A-Za-z0-9_-]{2}\|alpha/);
  const page = await f.read({ limit: 1 }); assert.equal(page.nextOffset, 2);
  const search = await f.read({ pattern: '(?<=a)mm' }); assert.match(search.text, /^3\|..\|gamma/);
  const last = await f.read({ offset: 3 }); assert.equal(last.nextOffset, null);
});
test('backslashes, all delimiters, literal dots, trailing newline and empty change', async t => {
  const f = await fixture(t, 'abc\n');
  let [a] = await f.addresses();
  await f.edit([{ address: a, op: 'substitute', pattern: 'b', replacement: '\\' }]); assert.equal(await f.text(), 'a\\c\n');
  [a] = await f.addresses();
  await f.edit([{ address: a, op: 'change', text: '.\n..\nx\n' }]); assert.equal(await f.text(), '.\n..\nx\n');
  [a] = await f.addresses();
  await f.edit([{ address: a, op: 'substitute', pattern: '\\.', replacement: '/@#~%=:;,+^!|' }]);
  assert.equal((await f.text()).split('\n')[0], '/@#~%=:;,+^!|');
  [a] = await f.addresses(); await f.edit([{ address: a, op: 'change', text: '' }]); assert.equal(await f.text(), '..\nx\n');
});
test('batch text payloads, call-start hashes and print after editing', async t => {
  const f = await fixture(t, 'abc def\nbeta\n'); const [a, b] = await f.addresses();
  const result = await f.edit([
    { address: b, op: 'change', text: 'B' },
    { address: a, op: 'substitute', pattern: 'abc', replacement: 'ABC' },
    { address: a, op: 'substitute', pattern: 'def', replacement: 'DEF' },
    { address: '1,2', op: 'print' },
  ]);
  assert.equal(await f.text(), 'ABC DEF\nB\n'); assert.match(result.text, /# printed/); assert.equal(result.committed, true);
});
test('lookaround, captures, case-insensitive global substitution and transliteration', async t => {
  const f = await fixture(t, 'preFoo prefoo other\n'); let [a] = await f.addresses();
  await f.edit([{ address: a, op: 'substitute', pattern: '(?<=pre)(foo)', replacement: '${1}X$$', global: true, caseInsensitive: true }]);
  assert.equal(await f.text(), 'preFooX$ prefooX$ other\n');
  [a] = await f.addresses(); await f.edit([{ address: a, op: 'transliterate', sourceChars: 'pre', targetChars: 'PRE' }]);
  assert.equal(await f.text(), 'PREFooX$ PREfooX$ othER\n');
});
test('where and inverse where operate within verified ranges', async t => {
  const f = await fixture(t, 'keep\nTODO one\nTODO two\nkeep2\n'); let a = await f.addresses();
  await f.edit([{ address: `${a[0]},${a[3]}`, op: 'delete', where: 'TODO' }]); assert.equal(await f.text(), 'keep\nkeep2\n');
  a = await f.addresses(); await f.edit([{ address: `${a[0]},${a[1]}`, op: 'change', text: 'other', where: '2', invert: true }]); assert.equal(await f.text(), 'other\nkeep2\n');
});
test('indent, dedent, sort and join', async t => {
  const f = await fixture(t, 'c\na\nb\n'); let a = await f.addresses();
  await f.edit([{ address: `${a[0]},${a[2]}`, op: 'sort' }]); assert.equal(await f.text(), 'a\nb\nc\n');
  a = await f.addresses(); await f.edit([{ address: a[0], op: 'indent', levels: 2 }, { address: a[0], op: 'dedent' }], { shiftWidth: 2 }); assert.equal(await f.text(), '  a\nb\nc\n');
  a = await f.addresses(); await f.edit([{ address: `${a[0]},${a[2]}`, op: 'join' }]); assert.equal(await f.text(), '  a b c\n');
});
test('no-match, undefined captures and a stale later command write nothing', async t => {
  const f = await fixture(t, 'abc\nnext\n'); const [a] = await f.addresses();
  for (const command of [
    { address: a, op: 'substitute', pattern: 'missing', replacement: 'x' },
    { address: a, op: 'substitute', pattern: '(b)', replacement: '$2' },
  ]) { await assert.rejects(f.edit([command])); assert.equal(await f.text(), 'abc\nnext\n'); }
  await assert.rejects(f.edit([{ address: a, op: 'change', text: 'changed' }, { address: '999|AA|', op: 'delete' }]));
  assert.equal(await f.text(), 'abc\nnext\n');
});
test('dry-run and print-only calls do not rewrite bytes or inode', async t => {
  const f = await fixture(t, 'abc'); const [a] = await f.addresses(); const before = await stat(f.path);
  const preview = await f.edit([{ address: a, op: 'change', text: 'preview' }], { dryRun: true });
  assert.equal(preview.committed, false); assert.match(preview.text, /Preview only/); assert.equal(await f.text(), 'abc');
  await f.edit([{ address: '1', op: 'print' }]); await f.edit([{ address: a, op: 'substitute', pattern: 'abc', replacement: 'abc' }]);
  const after = await stat(f.path); assert.equal(before.ino, after.ino); assert.equal(before.mtimeMs, after.mtimeMs); assert.equal(await f.text(), 'abc');
});
for (const initial of ['abc', 'abc\n', 'abc\r\nnext\r\n', '\ufeffabc\r\n']) {
  test(`preserves BOM/newline policy ${JSON.stringify(initial)}`, async t => {
    const f = await fixture(t, initial); const [a] = await f.addresses();
    await f.edit([{ address: a, op: 'substitute', pattern: 'abc', replacement: 'ABC' }]);
    assert.equal(await f.text(), initial.replace('abc', 'ABC'));
  });
}
test('creates missing files and transfers lines across files without retyping', async t => {
  const f = await fixture(t); const a = await f.addresses(); const dest = join(f.dir, 'new file.txt');
  const res = await f.edit([{ address: a[1], op: 'move', destination: '0|AA|', destinationPath: dest }]);
  assert.equal(res.changed.length, 2); assert.equal(await f.text(), 'alpha\ngamma\n'); assert.equal(await readFile(dest, 'utf8'), 'beta\n');
  const created = join(f.dir, 'created.txt');
  await f.edit([{ path: created, address: '0|AA|', op: 'append', text: '.\n..' }]); assert.equal(await readFile(created, 'utf8'), '.\n..\n');
});
test('cross-file late error and missing destination directory preserve all inputs', async t => {
  const f = await fixture(t); const a = await f.addresses(); const dest = join(f.dir, 'new.txt');
  await assert.rejects(f.edit([{ address: a[0], op: 'copy', destinationPath: dest, destination: '0|AA|' }, { address: '999|AA|', op: 'delete' }]));
  assert.equal(await f.text(), 'alpha\nbeta\ngamma\n'); await assert.rejects(stat(dest));
  await assert.rejects(f.edit([{ address: a[0], op: 'move', destinationPath: join(f.dir, 'missing', 'new'), destination: '0|AA|' }]));
  assert.equal(await f.text(), 'alpha\nbeta\ngamma\n');
});
test('same-file copy/move to zero and mixed structural commands', async t => {
  const f = await fixture(t); let a = await f.addresses();
  await f.edit([{ address: a[2], op: 'move', destination: '0|AA|' }]); assert.equal(await f.text(), 'gamma\nalpha\nbeta\n');
  a = await f.addresses(); await f.edit([{ address: a[2], op: 'copy', destination: a[0] }]); assert.equal(await f.text(), 'gamma\nbeta\nalpha\nbeta\n');
});
test('notebooks: IDs, transfers, metadata precision and source string/list representation', async t => {
  const f = await fixture(t); const path = join(f.dir, 'nb.ipynb');
  const original = '{"cells":[{"id":"abc123","cell_type":"code","source":["one\\n","two"],"outputs":[]},{"id":"def456","cell_type":"code","source":"dest\\n"}],"metadata":{"big":999999999999999999999999999999,"ratio":1.00},"nbformat":4}';
  await writeFile(path, original);
  const outline = await openDocument({ path }, f.dir); assert.match(outline.text, /# cell abc123/);
  const read = await readText({ path, cell: 'abc' }, f.dir); const addr = read.text.split('\n')[1].split('|').slice(0,2).join('|')+'|';
  await f.edit([{ path, cell: 'abc', address: addr, op: 'move', destinationCell: 'def', destination: '0|AA|' }]);
  const after = await readFile(path, 'utf8'); assert.match(after, /999999999999999999999999999999/); assert.match(after, /1\.00/);
  const nb = JSON.parse(after); assert.deepEqual(nb.cells[0].source, ['one']); assert.equal(nb.cells[1].source, 'two\ndest\n'); assert.deepEqual(nb.cells[0].outputs, []);
  await assert.rejects(f.edit([{ path, cell: 'abc', address: '1', op: 'print' }, { path, address: '1', op: 'print' }]), /mix raw notebook/);
});
test('notebook cell prefix ambiguity and invalid ID leave file unchanged', async t => {
  const f = await fixture(t); const path = join(f.dir, 'nb.ipynb');
  const raw = JSON.stringify({ cells: [{ id: 'abc1', source: 'x' }, { id: 'abc2', source: 'y' }] }); await writeFile(path, raw);
  await assert.rejects(readText({ path, cell: 'abc' }, f.dir), /Ambiguous/);
  await assert.rejects(readText({ path, cell: 'missing' }, f.dir), /No notebook cell/); assert.equal(await readFile(path, 'utf8'), raw);
});
test('symlinks and permissions survive edits', { skip: process.platform === 'win32' }, async t => {
  const f = await fixture(t); await chmod(f.path, 0o751); const link = join(f.dir, 'link.txt'); await symlink(f.path, link);
  const a = await f.addresses(); await f.edit([{ path: link, address: a[0], op: 'change', text: 'changed' }]);
  assert.equal((await lstat(link)).isSymbolicLink(), true); assert.equal((await stat(f.path)).mode & 0o777, 0o751);
  const broken = join(f.dir, 'broken'); await symlink(join(f.dir, 'absent'), broken);
  await assert.rejects(f.edit([{ path: broken, address: '0|AA|', op: 'append', text: 'x' }]), /Broken symlink/);
});
test('rejects binary and invalid UTF-8 without modification', async t => {
  const f = await fixture(t);
  for (const bytes of [Buffer.from([0, 1]), Buffer.from([0xff, 0xfe])]) {
    await writeFile(f.path, bytes); await assert.rejects(f.read(), /rejected/); assert.deepEqual(await f.bytes(), bytes);
  }
});
test('long lines show their addresses, retain full output and never repeat empty continuation', async t => {
  const f = await fixture(t, 'x'.repeat(60_000)+'\nnext\n');
  const res = await f.read(); t.after(() => discardOutput(res));
  assert.match(res.text, /^1\|..\|xxx/); assert.match(res.text, /line content truncated/); assert.doesNotMatch(res.text, /offset=1\b/); assert.ok(res.fullOutputPath);
  assert.match(await readFile(res.fullOutputPath,'utf8'), /x{60000}/);
});
test('large diff is a successful committed edit, not an output-overflow failure', async t => {
  const f = await fixture(t, Array.from({length:5500}, (_,i) => `old ${i} ${'x'.repeat(1000)}\n`).join(''));
  const first = (await f.read({ limit: 1 })).text.split('\n')[0].split('|').slice(0,2).join('|')+'|';
  const last = (await f.read({ offset: 5500 })).text.split('\n')[0].split('|').slice(0,2).join('|')+'|';
  const res = await f.edit([{ address: `${first},${last}`, op: 'substitute', pattern: 'old', replacement: 'new' }]); t.after(() => discardOutput(res));
  assert.equal(res.committed, true); assert.equal((await f.text()).split('\n').filter(Boolean).every(l => l.startsWith('new')), true); assert.ok(res.fullOutputPath);
});
test('cancellation and computation timeout leave files untouched', async t => {
  const f = await fixture(t); const [a] = await f.addresses();
  const cancelled = new AbortController(); cancelled.abort();
  await assert.rejects(f.edit([{address:a,op:'delete'}],{},cancelled.signal), /aborted/);
  await assert.rejects(runEngine({action:'read',files:[{id:'0',name:'f',text:'x\n'}]}, undefined, {timeoutMs:1}), /exceeded/);
  assert.equal(await f.text(), 'alpha\nbeta\ngamma\n');
});
test('concurrent mutations serialize and a stale second edit fails', async t => {
  const f = await fixture(t); const [a] = await f.addresses();
  const settled = await Promise.allSettled([f.edit([{address:a,op:'change',text:'ONE'}]), f.edit([{address:a,op:'change',text:'TWO'}])]);
  assert.equal(settled.filter(r=>r.status==='fulfilled').length,1); assert.equal(await f.text(),'ONE\nbeta\ngamma\n');
});
test('commit detects an intervening external writer', async t => {
  const f = await fixture(t); const bytes = await f.bytes(), info=await stat(f.path);
  const files=[{id:'0',path:f.path,exists:true,bytes,info}];
  await writeFile(f.path,'external\n');
  await assert.rejects(commitChanges([{id:'0',text:'ours\n'}],files,new Map(),undefined),/changed during/);
  assert.equal(await f.text(),'external\n'); assert.deepEqual((await readdir(f.dir)).filter(n=>n.startsWith('.pi-exhash')),[]);
});
test('code/Markdown outlines, verified sections, search and resolved links', async t => {
  const f = await fixture(t); const path=join(f.dir,'doc.md'); await writeFile(path,'# Main\nintro\n## Child\n[target](other.md)\n');
  const outline=await openDocument({path},f.dir); const token=outline.text.match(/^\s*(\S+\.\|\S+)/m)[1];
  const view=await openDocument({path,tokens:[token]},f.dir); assert.match(view.text,/1\|..\|# Main/);
  const search=await openDocument({path,pattern:'intro'},f.dir); assert.match(search.text,/2\|..\|intro/);
  const links=await openDocument({path,links:true},f.dir); assert.ok(links.text.includes(join(f.dir,'other.md')));
  await writeFile(path,'# Changed\nintro\n## Child\n[target](other.md)\n'); await assert.rejects(openDocument({path,tokens:[token]},f.dir),/Stale/);
  const code=join(f.dir,'code.ts'); await writeFile(code,'export function test() { return 1; }\n');
  assert.match((await openDocument({path:code},f.dir)).text,/test/);
});
test('standalone copied extension runs with an empty PATH', async t => {
  const f=await fixture(t); const copy=join(f.dir,'portable'); await mkdir(copy);
  const root=fileURLToPath(new URL('../',import.meta.url));
  for (const name of ['backend.mjs','runner.mjs','engine.json','engine.wasm.gz']) await cp(join(root,name),join(copy,name));
  const program=`import {readText} from './backend.mjs'; console.log((await readText({path:'../file.txt'},process.cwd())).text);`;
  const result=spawnSync(process.execPath,['--input-type=module','-e',program],{cwd:copy,env:{...process.env,PATH:''},encoding:'utf8'});
  assert.equal(result.status,0,result.stderr); assert.match(result.stdout,/1\|..\|alpha/);
});
