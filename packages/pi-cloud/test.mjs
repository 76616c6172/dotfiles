import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { activate, allowedPath, createSnapshot, currentId, decodeSnapshot, encodeSnapshot, mergePackageSettings, packageSource, snapshotId, smoke, verifyRelease } from './bundle.mjs';

function temporary(t) {
  const root = mkdtempSync(join(tmpdir(), 'pi-cloud-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true })); return root;
}
function put(path, data) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, data); }
function fixture(revision = 'first') {
  const texts = {
    'package.json': JSON.stringify({ nox: { extensions: ['./extensions/notify.ts'] } }),
    'package-lock.json': '{}', 'loader.ts': revision, 'smoke.ts': '// smoke',
    'extensions/notify.ts': '// extension', 'extensions/pi-tool-display/config.json': '{"theme":"initial"}',
  };
  const files = Object.fromEntries(Object.entries(texts).sort().map(([path, text]) => [path, {
    sha256: createHash('sha256').update(text).digest('hex'), data: Buffer.from(text).toString('base64'),
  }]));
  const snapshot = { version: 1, sourceRevision: 'a'.repeat(40), dirtyFiles: [], files };
  return { ...snapshot, id: snapshotId(snapshot) };
}
function release(root, snapshot) {
  const directory = join(root, 'releases', snapshot.id);
  for (const [path, file] of Object.entries(snapshot.files)) put(join(directory, path), Buffer.from(file.data, 'base64'));
  put(join(directory, 'snapshot.json'), JSON.stringify({ version: snapshot.version, sourceRevision: snapshot.sourceRevision, dirtyFiles: snapshot.dirtyFiles,
    files: Object.fromEntries(Object.entries(snapshot.files).map(([p, f]) => [p, f.sha256])), id: snapshot.id }));
  return directory;
}
test('smoke validates runtime behavior without requiring a tested Pi version', t => {
  const root = temporary(t), directory = release(root, fixture());
  const pi = join(root, 'pi');
  put(pi, `#!${process.execPath}
const fs = require('node:fs');
if (process.argv.includes('--version')) throw new Error('No version gate');
fs.writeFileSync(process.env.PI_CODING_AGENT_DIR + '/smoke.json', JSON.stringify({ registered: true }));
`);
  chmodSync(pi, 0o700);
  assert.deepEqual(smoke(directory, pi), { registered: true });
  put(pi, `#!${process.execPath}\nprocess.exit(0);\n`);
  assert.throws(() => smoke(directory, pi), /did not complete/);
});

test('allowlist excludes credentials, instructions, excluded extensions, caches, and dependencies', () => {
  for (const path of ['auth.json', 'settings.json', 'models.json', 'AGENTS.md', 'SYSTEM.md', 'extensions/pi-grok/index.ts', 'extensions/pi-diff-review/src/index.ts', 'extensions/.deprecated-extensions/old.ts', 'extensions/pi-changes/tests/runtime.test.ts', 'extensions/pi-changes/node_modules/diff/index.js', 'extensions/pi-tool-display/src/../../auth.json', '/loader.ts', '../loader.ts']) assert.equal(allowedPath(path), false, path);
  for (const path of ['extensions/pi-changes/view.ts', 'extensions/exhash-tools/engine.wasm.gz', 'extensions/notify.ts']) assert.equal(allowedPath(path), true, path);
});
test('snapshots round-trip and reject altered bytes or identities', () => {
  const snapshot = fixture(); assert.deepEqual(decodeSnapshot(encodeSnapshot(snapshot)), snapshot);
  snapshot.files['loader.ts'].data = Buffer.from('altered').toString('base64');
  assert.throws(() => decodeSnapshot(encodeSnapshot(snapshot)), /Checksum/);
  const changed = fixture(); changed.id = '0'.repeat(64);
  assert.throws(() => decodeSnapshot(encodeSnapshot(changed)), /identity/);
});
test('archive path injection and unsupported formats are rejected before extraction', () => {
  const snapshot = fixture(); snapshot.files['../../auth.json'] = snapshot.files['loader.ts']; snapshot.id = snapshotId(snapshot);
  assert.throws(() => decodeSnapshot(encodeSnapshot(snapshot)), /Invalid snapshot file/);
  const newer = fixture(); newer.version = 2; newer.id = snapshotId(newer);
  assert.throws(() => decodeSnapshot(encodeSnapshot(newer)), /manifest/);
});
test('package merge preserves app-managed fields and user packages without duplicates', () => {
  const original = { transport: 'sse', enabledModels: ['one'], theme: 'custom', packages: [{ source: 'npm:other', extensions: ['one.ts'] }] };
  const merged = mergePackageSettings(original);
  assert.deepEqual(merged, { ...original, packages: [...original.packages, packageSource] });
  assert.deepEqual(mergePackageSettings(merged), merged);
  assert.deepEqual(mergePackageSettings({ packages: [{ source: packageSource }] }).packages, [{ source: packageSource }]);
  assert.throws(() => mergePackageSettings({ packages: 'invalid' }), /array/);
});
test('activation and rollback preserve credentials, settings changes and extension preferences', t => {
  const agent = temporary(t), root = join(agent, 'nox-extensions');
  const first = fixture(), second = fixture('second'); release(root, first); release(root, second);
  const settings = { transport: 'sse', enabledModels: ['one'], theme: 'original' };
  put(join(agent, 'settings.json'), JSON.stringify(settings));
  put(join(agent, 'auth.json'), 'credential sentinel'); put(join(agent, 'models.json'), 'model sentinel');
  let checks = 0; const verify = () => { checks++; return { pi: '1.1.0' }; };
  const installed = activate(root, agent, first.id, verify);
  assert.equal(currentId(root), first.id); assert.equal(currentId(root, 'previous'), null);
  assert.deepEqual(JSON.parse(readFileSync(join(installed.backup, 'settings.json'))), settings);
  put(join(agent, 'extensions/pi-tool-display/config.json'), '{"theme":"remote preference"}');
  activate(root, agent, second.id, verify);
  assert.equal(currentId(root, 'previous'), first.id);
  const modified = JSON.parse(readFileSync(join(agent, 'settings.json'))); modified.theme = 'new preference';
  put(join(agent, 'settings.json'), JSON.stringify(modified));
  activate(root, agent, currentId(root, 'previous'), verify);
  assert.equal(currentId(root), first.id); assert.equal(currentId(root, 'previous'), second.id); assert.equal(checks, 3);
  assert.deepEqual(JSON.parse(readFileSync(join(agent, 'settings.json'))), modified);
  assert.equal(readFileSync(join(agent, 'extensions/pi-tool-display/config.json'), 'utf8'), '{"theme":"remote preference"}');
  assert.equal(readFileSync(join(agent, 'auth.json'), 'utf8'), 'credential sentinel');
  assert.equal(readFileSync(join(agent, 'models.json'), 'utf8'), 'model sentinel');
});
test('failed runtime validation leaves the current selection and settings unchanged', t => {
  const agent = temporary(t), root = join(agent, 'nox-extensions');
  const first = fixture(), second = fixture('second'); release(root, first); release(root, second);
  activate(root, agent, first.id, () => ({})); const before = readFileSync(join(agent, 'settings.json'), 'utf8');
  assert.throws(() => activate(root, agent, second.id, () => { throw new Error('unsupported Pi'); }), /unsupported/);
  assert.equal(currentId(root), first.id); assert.equal(currentId(root, 'previous'), null);
  assert.equal(readFileSync(join(agent, 'settings.json'), 'utf8'), before);
});
test('modified release files and unmanaged duplicate extensions block activation', t => {
  const agent = temporary(t), root = join(agent, 'nox-extensions'), snapshot = fixture();
  const directory = release(root, snapshot);
  put(join(agent, 'extensions/notify.ts'), '// existing personal extension');
  assert.throws(() => activate(root, agent, snapshot.id, () => ({})), /Unmanaged duplicate/);
  put(join(directory, 'loader.ts'), 'modified');
  assert.throws(() => verifyRelease(directory), /changed/);
});
test('source snapshots preserve dirty edits, reject symlinks, and exclude private files', t => {
  const repo = temporary(t), tool = join(repo, 'packages/pi-cloud');
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { stdio: 'pipe' });
  git('init', '-b', 'main'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid'); git('config', 'commit.gpgsign', 'false');
  const source = 'dotfiles/pi/agent/extensions/notify.ts';
  put(join(repo, source), 'original');
  put(join(repo, 'dotfiles/pi/agent/auth.json'), 'never export this');
  put(join(repo, 'dotfiles/pi/agent/extensions/exhash-tools/engine.wasm.gz'), 'fixture');
  put(join(repo, 'dotfiles/pi/agent/extensions/exhash-tools/engine.json'), '{}');
  put(join(repo, 'dotfiles/pi/agent/extensions/exhash-tools/index.ts'), '// engine entry');
  put(join(repo, 'dotfiles/pi/agent/extensions/pi-changes/view.ts'), '// local-only extension');
  for (const name of ['package-lock.json', 'loader.ts', 'smoke.ts']) put(join(tool, name), '{}');
  put(join(tool, 'package.json'), JSON.stringify({ nox: { extensions: ['./extensions/notify.ts', './extensions/exhash-tools/index.ts'] } }));
  git('add', '.'); git('commit', '-m', 'fixture');
  put(join(repo, source), 'personal patch');
  assert.throws(() => createSnapshot(repo, tool), /--allow-dirty/);
  const snapshot = createSnapshot(repo, tool, true);
  assert.deepEqual(snapshot.dirtyFiles, [source]);
  assert.equal(Buffer.from(snapshot.files['extensions/notify.ts'].data, 'base64').toString(), 'personal patch');
  assert.equal(JSON.stringify(snapshot).includes('never export this'), false);
  assert.equal(Object.keys(snapshot.files).some(path => path.includes('pi-changes')), false);
  rmSync(join(repo, source)); symlinkSync('../auth.json', join(repo, source));
  assert.throws(() => createSnapshot(repo, tool, true), /regular file/);
});
