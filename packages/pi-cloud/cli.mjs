#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createSnapshot, decodeSnapshot, encodeSnapshot } from './bundle.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, strict: true, options: {
  output: { type: 'string' }, host: { type: 'string' }, workspace: { type: 'string' }, id: { type: 'string' },
  'allow-dirty': { type: 'boolean' }, yes: { type: 'boolean' }, help: { type: 'boolean' },
} });
const [command, file] = positionals;
if (values.help || !command) {
  console.log(`Usage: pi-cloud COMMAND [options]
  snapshot --output FILE [--allow-dirty]     Credentials-free, content-hashed snapshot
  inspect FILE                             Verify and list a snapshot's contents
  deploy FILE --host HOST --workspace ID --yes
  status --host HOST --workspace ID
  check --host HOST --workspace ID [--id SNAPSHOT]
  rollback --host HOST --workspace ID --yes

Requires local Node 22+, Git and SSH; remote Docker, an existing workspace with
Node/npm, flock and installed Original Pi CLI. HOST is an SSH destination, ID is
the app's eight-character workspace ID. Deployment takes the app's Pi config
lock, installs locked dependencies without scripts, and runs an offline check.
Activation changes only the managed package declaration and release pointer.
Start a new Original Pi session (or /reload when idle) to load the new snapshot.
Rollback revalidates and activates the previous snapshot, keeping other settings.
No app image builds, promotion, credential transfer or automatic Pi upgrades.
Snapshots, backups and old releases are retained until you explicitly remove them.`);
} else if (command === 'snapshot') {
  if (!values.output || file || positionals.length !== 1) throw new Error('Use snapshot --output FILE [--allow-dirty]');
  const snapshot = createSnapshot(fileURLToPath(new URL('../../', import.meta.url)), fileURLToPath(new URL('.', import.meta.url)), values['allow-dirty']);
  const bytes = encodeSnapshot(snapshot); decodeSnapshot(bytes);
  writeFileSync(values.output, bytes, { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ file: values.output, id: snapshot.id, sourceRevision: snapshot.sourceRevision, dirtyFiles: snapshot.dirtyFiles, files: Object.keys(snapshot.files).length }, null, 2));
} else if (command === 'inspect') {
  if (!file || positionals.length !== 2) throw new Error('Use inspect FILE');
  const snapshot = decodeSnapshot(readFileSync(file));
  console.log(JSON.stringify({ id: snapshot.id, sourceRevision: snapshot.sourceRevision, dirtyFiles: snapshot.dirtyFiles, files: Object.keys(snapshot.files).sort() }, null, 2));
} else if (['deploy', 'status', 'check', 'rollback'].includes(command)) {
  if (!values.host || !/^[a-zA-Z0-9][a-zA-Z0-9_.@:-]*$/.test(values.host)) throw new Error('Provide --host SSH_DESTINATION');
  if (!/^[a-f0-9]{8}$/.test(values.workspace ?? '')) throw new Error('Provide --workspace EIGHT_HEX_CHARACTERS');
  if ((command === 'deploy' || command === 'rollback') && !values.yes) throw new Error('Review the snapshot; use --yes to change the remote extension selection');
  if (command === 'deploy' ? !file || positionals.length !== 2 : positionals.length !== 1) throw new Error('Only deploy accepts a snapshot file');
  if (values.id && (command !== 'check' || !/^[a-f0-9]{64}$/.test(values.id))) throw new Error('--id requires check and a snapshot hash');
  const input = command === 'deploy' ? readFileSync(file) : '';
  if (command === 'deploy') decodeSnapshot(input);
  const source = readFileSync(new URL('./bundle.mjs', import.meta.url), 'utf8') + '\nawait remoteMain(JSON.parse(process.argv[1]));\n';
  const quote = s => `'${s.replaceAll("'", "'\\''")}'`;
  const args = ['docker', 'exec', '-i', 'agents-in-the-cloud-system', 'docker', 'exec', '-i', '-u', 'agents-in-the-cloud', `agents-in-the-cloud-${values.workspace}`,
    'sh', '-c', 'mkdir -p "$HOME/.pi" && exec flock -w 120 "$HOME/.pi/agents-in-the-cloud-config.lock" node --input-type=module -e "$1" "$2"',
    'pi-cloud', source, JSON.stringify({ command, id: values.id })];
  const result = spawnSync('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', values.host, args.map(quote).join(' ')], { input, stdio: ['pipe', 'inherit', 'inherit'] });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} else throw new Error(`Unknown command: ${command}`);
