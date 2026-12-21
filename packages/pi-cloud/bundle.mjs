import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';

export const packageSource = './nox-extensions/current';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const templates = ['package.json', 'package-lock.json', 'loader.ts', 'smoke.ts'];

// An allowlist, not a recursive ~/.pi copy. New runtime assets need explicit review.
export function allowedPath(path) {
  return templates.includes(path)
    || /^extensions\/(follow-on-type|notify|window-title-status)\.ts$/.test(path)
    || /^extensions\/pi-changes\/[a-z-]+\.ts$/.test(path)
    || /^extensions\/pi-tool-display\/(index\.ts|tool-display-api-consumer\.(js|d\.ts)|config\.json|LICENSE|src\/[a-z-]+\.ts)$/.test(path)
    || /^extensions\/exhash-tools\/(index\.ts|backend\.mjs|runner\.mjs|engine\.json|engine\.wasm\.gz|THIRD-PARTY-NOTICES\.txt|licenses\/[A-Za-z0-9_.-]+)$/.test(path);
}
function identity(snapshot) {
  return { version: snapshot.version, sourceRevision: snapshot.sourceRevision, dirtyFiles: snapshot.dirtyFiles,
    files: Object.fromEntries(Object.keys(snapshot.files).sort().map(path => [path, snapshot.files[path].sha256])) };
}
export function snapshotId(snapshot) { return digest(JSON.stringify(identity(snapshot))); }

export function createSnapshot(repo, toolDirectory, allowDirty = false) {
  const git = args => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
  const prefix = 'dotfiles/pi/agent/';
  const profile = JSON.parse(readFileSync(join(toolDirectory, 'package.json'), 'utf8'));
  const roots = profile.nox.extensions.map(entry => entry.replace(/^\.\//, '').replace(/index\.ts$/, ''));
  const paths = git(['ls-files', '-z', '--', `${prefix}extensions`]).split('\0')
    .filter(path => {
      const relative = path.slice(prefix.length);
      return allowedPath(relative) && roots.some(root => root.endsWith('/') ? relative.startsWith(root) : relative === root);
    }).sort();
  const files = {};
  const add = (name, source) => {
    if (!lstatSync(source).isFile()) throw new Error(`Not a regular file (symlinks are not packaged): ${source}`);
    const bytes = readFileSync(source);
    files[name] = { sha256: digest(bytes), data: bytes.toString('base64') };
  };
  for (const path of paths) add(path.slice(prefix.length), join(repo, path));
  for (const path of templates) add(path, join(toolDirectory, path));
  for (const entry of profile.nox.extensions) if (!files[entry.replace(/^\.\//, '')]) throw new Error(`Missing entry: ${entry}`);
  for (const asset of ['extensions/exhash-tools/engine.wasm.gz', 'extensions/exhash-tools/engine.json']) {
    if (!files[asset]) throw new Error(`Missing runtime asset: ${asset}`);
  }
  const dirtyFiles = git(['diff', '--name-only', 'HEAD', '--', ...paths]).split('\n').filter(Boolean).sort();
  if (dirtyFiles.length && !allowDirty) throw new Error(`Selected extension files have local edits. Review them and use --allow-dirty to snapshot without committing:\n${dirtyFiles.join('\n')}`);
  const snapshot = { version: 1, sourceRevision: git(['rev-parse', 'HEAD']), dirtyFiles, files };
  return { ...snapshot, id: snapshotId(snapshot) };
}
export function encodeSnapshot(snapshot) { return gzipSync(JSON.stringify(snapshot)); }
export function decodeSnapshot(bytes) {
  const snapshot = JSON.parse(gunzipSync(bytes, { maxOutputLength: 32 * 1024 * 1024 }));
  if (snapshot.version !== 1 || !hex(snapshot.id) || !/^[a-f0-9]{40}$/.test(snapshot.sourceRevision)
      || !Array.isArray(snapshot.dirtyFiles) || !snapshot.dirtyFiles.every(p => typeof p === 'string')
      || !snapshot.files || typeof snapshot.files !== 'object' || Array.isArray(snapshot.files)) throw new Error('Invalid snapshot manifest');
  if (!Object.keys(snapshot.files).length || Object.keys(snapshot.files).length > 500) throw new Error('Invalid file count');
  for (const [path, file] of Object.entries(snapshot.files)) {
    if (!allowedPath(path) || !file || !hex(file.sha256) || typeof file.data !== 'string') throw new Error(`Invalid snapshot file: ${path}`);
    const content = Buffer.from(file.data, 'base64');
    if (content.toString('base64') !== file.data || digest(content) !== file.sha256) throw new Error(`Checksum mismatch: ${path}`);
  }
  for (const path of templates) if (!snapshot.files[path]) throw new Error(`Missing ${path}`);
  if (snapshotId(snapshot) !== snapshot.id) throw new Error('Snapshot identity mismatch');
  return snapshot;
}
export function verifyRelease(directory) {
  const manifest = JSON.parse(readFileSync(join(directory, 'snapshot.json'), 'utf8'));
  if (!hex(manifest.id) || manifest.id !== digest(JSON.stringify({ version: manifest.version, sourceRevision: manifest.sourceRevision, dirtyFiles: manifest.dirtyFiles, files: manifest.files }))) throw new Error('Invalid release identity');
  for (const [path, expected] of Object.entries(manifest.files)) {
    const file = join(directory, path);
    if (!allowedPath(path) || !lstatSync(file).isFile() || digest(readFileSync(file)) !== expected) throw new Error(`Release file changed: ${path}`);
  }
  return manifest;
}
function run(command, args, options = {}) {
  return execFileSync(command, args, { encoding: 'utf8', timeout: 120_000, maxBuffer: 8 * 1024 * 1024, ...options });
}
export function smoke(directory, pi) {
  verifyRelease(directory);
  const temp = mkdtempSync(join(tmpdir(), 'nox-pi-check-'));
  try {
    const agent = join(temp, 'agent'); mkdirSync(agent, { mode: 0o700 });
    // Native Pi isolation: do not read/copy host auth, models, instructions, or sessions.
    const output = run(pi, ['--mode', 'rpc', '--offline', '--no-session', '--no-extensions', '--no-context-files', '--no-skills', '--no-prompt-templates', '--no-themes', '-e', join(directory, 'smoke.ts')], {
      cwd: temp, input: '', env: { ...process.env, PI_CODING_AGENT_DIR: agent },
    });
    const report = join(agent, 'smoke.json');
    if (!existsSync(report)) throw new Error(`Pi registration/tool check did not complete:\n${output}`);
    return JSON.parse(readFileSync(report, 'utf8'));
  } finally { rmSync(temp, { recursive: true, force: true }); }
}
function atomicJson(path, value) {
  const temporary = `${path}.${randomUUID()}`;
  writeFileSync(temporary, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  renameSync(temporary, path);
}
function point(root, name, id) {
  const temporary = join(root, `${name}.${randomUUID()}`);
  symlinkSync(`releases/${id}`, temporary);
  renameSync(temporary, join(root, name));
}
export function currentId(root, name = 'current') {
  const link = join(root, name);
  // Include broken links in the check; never silently replace foreign paths.
  if (!readdirSync(root).includes(name)) return null;
  if (!lstatSync(link).isSymbolicLink()) throw new Error(`${link} is not a managed symlink`);
  const target = readlinkSync(link);
  if (!/^releases\/[a-f0-9]{64}$/.test(target)) throw new Error(`Unexpected release target: ${target}`);
  return target.slice('releases/'.length);
}
export function mergePackageSettings(settings) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('Invalid Pi settings');
  const packages = settings.packages ?? [];
  if (!Array.isArray(packages)) throw new Error('Pi packages must be an array');
  return { ...settings, packages: packages.some(p => (typeof p === 'string' ? p : p?.source) === packageSource) ? packages : [...packages, packageSource] };
}
export function activate(root, agent, id, verify) {
  if (!hex(id)) throw new Error('Expected a snapshot ID');
  const directory = join(root, 'releases', id);
  const manifest = verifyRelease(directory);
  const profile = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
  for (const entry of profile.nox.extensions) {
    const path = join(agent, entry);
    if (existsSync(path)) throw new Error(`Unmanaged duplicate extension exists: ${path}`);
  }
  const report = verify(directory);
  const settingsPath = join(agent, 'settings.json');
  const before = existsSync(settingsPath) ? JSON.parse(readFileSync(settingsPath, 'utf8')) : {};
  const next = mergePackageSettings(before);
  const old = currentId(root);
  const previous = currentId(root, 'previous');
  const backup = join(root, 'backups', `${new Date().toISOString().replaceAll(':', '-')}-${randomUUID()}`);
  mkdirSync(backup, { recursive: true, mode: 0o700 });
  if (existsSync(settingsPath)) writeFileSync(join(backup, 'settings.json'), readFileSync(settingsPath), { mode: 0o600, flag: 'wx' });
  atomicJson(join(backup, 'activation.json'), { current: old, previous, next: id });
  // Seed only this extension's preferences once; later UI edits remain user-owned.
  const preferences = join(agent, 'extensions/pi-tool-display/config.json');
  if (!existsSync(preferences)) {
    mkdirSync(dirname(preferences), { recursive: true, mode: 0o700 });
    writeFileSync(preferences, readFileSync(join(directory, 'extensions/pi-tool-display/config.json')), { flag: 'wx', mode: 0o600 });
  }
  // The app's own config lock is held by the caller. Only packages is merged.
  try {
    if (old && old !== id) point(root, 'previous', old);
    point(root, 'current', id);
    atomicJson(settingsPath, next);
  } catch (error) {
    if (old) point(root, 'current', old); else rmSync(join(root, 'current'), { force: true });
    if (previous) point(root, 'previous', previous); else rmSync(join(root, 'previous'), { force: true });
    throw error;
  }
  atomicJson(join(root, 'last-activation.json'), { id, previous: old, at: new Date().toISOString(), report });
  return { id, previous: old, backup, sourceRevision: manifest.sourceRevision, dirtyFiles: manifest.dirtyFiles, report };
}
export async function remoteMain(request) {
  const agent = join(homedir(), '.pi/agent');
  const root = join(agent, 'nox-extensions');
  mkdirSync(join(root, 'releases'), { recursive: true, mode: 0o700 });
  const pi = join(agent, 'bin/pi');
  if (request.command === 'status') {
    const id = currentId(root);
    console.log(JSON.stringify({ current: id, previous: currentId(root, 'previous'), pi: run(pi, ['--version']).trim(), manifest: id ? verifyRelease(join(root, 'releases', id)) : null }, null, 2));
    return;
  }
  let id = request.id;
  if (request.command === 'deploy') {
    const chunks = []; let length = 0;
    for await (const chunk of process.stdin) {
      length += chunk.length; if (length > 32 * 1024 * 1024) throw new Error('Snapshot is too large');
      chunks.push(chunk);
    }
    const snapshot = decodeSnapshot(Buffer.concat(chunks)); id = snapshot.id;
    const target = join(root, 'releases', id);
    if (!existsSync(target)) {
      const staging = mkdtempSync(join(root, 'releases/.staging-'));
      try {
        for (const [path, file] of Object.entries(snapshot.files)) {
          const destination = join(staging, path); mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
          writeFileSync(destination, Buffer.from(file.data, 'base64'), { mode: 0o600, flag: 'wx' });
        }
        atomicJson(join(staging, 'snapshot.json'), { ...identity(snapshot), id });
        console.error(run('npm', ['ci', '--ignore-scripts', '--legacy-peer-deps', '--omit=dev', '--no-audit', '--no-fund'], { cwd: staging }));
        smoke(staging, pi);
        renameSync(staging, target);
      } finally { rmSync(staging, { recursive: true, force: true }); }
    }
  } else if (request.command === 'rollback') {
    id = currentId(root, 'previous');
    if (!id) throw new Error('No previous snapshot exists');
  } else if (request.command !== 'check') throw new Error('Unknown remote command');
  if (request.command === 'check') {
    id ??= currentId(root);
    if (!hex(id)) throw new Error('No installed snapshot selected');
    console.log(JSON.stringify(smoke(join(root, 'releases', id), pi), null, 2));
  } else {
    console.log(JSON.stringify(activate(root, agent, id, directory => smoke(directory, pi)), null, 2));
  }
}
