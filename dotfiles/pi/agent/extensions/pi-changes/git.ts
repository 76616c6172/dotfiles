import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { chmod, lstat, mkdir, mkdtemp, open, readFile, readlink, realpath, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { setImmediate as yieldTurn } from "node:timers/promises";
import { structuredPatch } from "diff";
import { recentChange, type RecentChange } from "./recent.ts";

const MAX_TEXT = 256 * 1024;
const MAX_FILES = 500;
const BASELINE_BUDGET = 8 * 1024 * 1024;
const MAX_OUTPUT = 16 * 1024 * 1024;
const MAX_ROWS = 4000;
const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");

type SnapshotKind = "text" | "missing" | "binary" | "large" | "submodule" | "unavailable";
export interface Snapshot { kind: SnapshotKind; key: string; mode: string; text?: string }
const missing: Snapshot = { kind: "missing", key: "missing", mode: "000000" };
const same = (a: Snapshot, b: Snapshot) => a.key === b.key && a.mode === b.mode;
interface Entry { mode: string; oid: string }
interface RecentBaseline {
  message: string;
  head: string | null;
  work: [string, Snapshot][];
  index: [string, Snapshot][];
}
interface Baseline {
  version: 1;
  root: string;
  session: string;
  created: string;
  head: string | null;
  work: [string, Snapshot][];
  index: [string, Snapshot][];
  recent?: RecentBaseline;
}
export interface DiffRow {
  kind: "context" | "added" | "removed" | "hunk" | "note";
  text: string;
  oldLine?: number;
  newLine?: number;
}
export interface Change {
  id: string;
  path: string;
  state: string;
  added: number;
  removed: number;
  rows: DiffRow[];
  hunks: number[];
  fingerprint: string;
  limited: boolean;
  recent?: RecentChange;
}
export interface ChangesSnapshot { changes: Change[]; started: string; error?: string }

function run(cwd: string, args: string[], signal: AbortSignal, accepted = [0]): Promise<Buffer> {
  return new Promise((resolveResult, reject) => {
    execFile("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", ...args], {
      cwd, encoding: "buffer", maxBuffer: MAX_OUTPUT, timeout: 8000, signal,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_LITERAL_PATHSPECS: "1", GIT_TERMINAL_PROMPT: "0" },
    }, (error, stdout) => {
      if (!error || (typeof error.code === "number" && accepted.includes(error.code))) resolveResult(stdout);
      else reject(error);
    });
  });
}

function textSnapshot(data: Buffer, mode: string): Snapshot {
  const key = hash(data);
  // Invalid UTF-8 and NUL-containing files are never sent through a text diff.
  const text = data.toString("utf8");
  if (data.includes(0) || !Buffer.from(text).equals(data)) return { kind: "binary", key, mode };
  return { kind: "text", key, mode, text };
}

export function parseStatus(output: string): Map<string, string> {
  const result = new Map<string, string>();
  for (const record of output.split("\0")) {
    if (!record) continue;
    if (record.length < 4 || record[2] !== " ") throw new Error("Invalid Git status output");
    const path = record.slice(3), state = record.slice(0, 2);
    const previous = result.get(path);
    // A staged deletion with a recreated worktree file has both D and ?? records.
    result.set(path, previous && state === "??" ? previous[0] + "?" : state);
  }
  return result;
}

function parseEntries(output: string, index = false): Map<string, Entry> {
  const result = new Map<string, Entry>();
  for (const record of output.split("\0")) {
    if (!record) continue;
    const tab = record.indexOf("\t");
    const fields = record.slice(0, tab).split(" ");
    if (tab < 0 || fields.length !== 3) throw new Error("Invalid Git tree output");
    if (index && fields[2] !== "0") continue; // Unmerged entries have no stage-zero blob.
    result.set(record.slice(tab + 1), { mode: fields[0]!, oid: fields[index ? 1 : 2]! });
  }
  return result;
}

export function makeChange(path: string, layer: string, state: string, before: Snapshot, after: Snapshot): Change {
  const change: Change = {
    id: `${layer}:${path}`, path, state, added: 0, removed: 0, rows: [], hunks: [], limited: false,
    fingerprint: `${before.mode}:${before.key}:${after.mode}:${after.key}`,
  };
  const note = (text: string) => change.rows.push({ kind: "note", text });
  const textual = (s: Snapshot) => s.kind === "text" || s.kind === "missing";
  if (!textual(before) || !textual(after)) {
    change.limited = true;
    note([before, after].some((s) => s.kind === "submodule") ? "Submodule changed · inspect separately"
      : [before, after].some((s) => s.kind === "binary") ? "Binary file changed"
      : [before, after].some((s) => s.kind === "unavailable") ? "File unavailable · preview omitted"
      : "Large file or capped baseline · preview omitted");
    return change;
  }
  const patch = structuredPatch(path, path, before.text ?? "", after.text ?? "", undefined, undefined,
    { context: 2, timeout: 30, maxEditLength: 10000 });
  if (!patch) {
    change.limited = true;
    note("Diff too large · preview omitted");
    return change;
  }
  for (const hunk of patch.hunks) {
    if (change.rows.length < MAX_ROWS) {
      change.hunks.push(change.rows.length);
      change.rows.push({ kind: "hunk", text: `@@ −${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`,
        oldLine: hunk.oldStart, newLine: hunk.newStart });
    }
    let oldLine = hunk.oldStart, newLine = hunk.newStart;
    for (const line of hunk.lines) {
      const kind = line[0] === "+" ? "added" : line[0] === "-" ? "removed" : line[0] === " " ? "context" : "note";
      const row: DiffRow = { kind, text: line.slice(1) };
      if (kind === "added") { change.added++; row.newLine = newLine++; }
      if (kind === "removed") { change.removed++; row.oldLine = oldLine++; }
      if (kind === "context") { row.oldLine = oldLine++; row.newLine = newLine++; }
      if (change.rows.length < MAX_ROWS) change.rows.push(row);
    }
  }
  if (change.rows.length >= MAX_ROWS) {
    change.limited = true;
    note("Preview capped at 4,000 rows; counts include the full diff");
  }
  if (before.mode !== after.mode && before.kind !== "missing" && after.kind !== "missing") note(`Mode ${before.mode} → ${after.mode}`);
  if (!change.rows.length) note(before.kind === "missing" ? "Empty file added" : after.kind === "missing" ? "Empty file deleted" : "File metadata changed");
  return change;
}

/** Read-only Git observer. No index, refs, working files, or session transcript writes. */
export class GitChanges {
  readonly root: string;
  readonly cacheFile: string;
  private readonly session: string;
  private readonly abort = new AbortController();
  private baseline!: Baseline;
  private tree = new Map<string, Entry>();
  private blobs = new Map<string, Snapshot>();
  private workCache = new Map<string, { stamp: string; value: Snapshot }>();
  private patches = new Map<string, Change>();
  private work = new Map<string, Snapshot>();
  private initialIndex = new Map<string, Snapshot>();
  private recentTree = new Map<string, Entry>();
  private recentWork = new Map<string, Snapshot>();
  private recentIndex = new Map<string, Snapshot>();
  private recentPatches = new Map<string, { fingerprint: string; value: RecentChange | undefined }>();

  private constructor(root: string, session: string, cacheDir: string) {
    this.root = root;
    this.session = session;
    this.cacheFile = join(cacheDir, `${hash(`${root}\0${session}`)}.json`);
  }

  static async open(cwd: string, session: string, cacheDir = join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "pi-changes")): Promise<GitChanges | undefined> {
    const signal = new AbortController().signal;
    let root: string;
    try { root = (await run(cwd, ["rev-parse", "--show-toplevel"], signal)).toString().trimEnd(); }
    catch { return undefined; }
    const tracker = new GitChanges(await realpath(root), session, resolve(cacheDir));
    try { await tracker.initialize(); return tracker; }
    catch (error) { tracker.dispose(); throw error; }
  }

  get started(): string { return this.baseline.created; }
  get recentMessage(): string | undefined { return this.baseline.recent?.message; }
  async forgetRecent(): Promise<void> {
    if (!this.baseline.recent) return;
    delete this.baseline.recent;
    this.recentWork.clear(); this.recentIndex.clear(); this.recentTree = new Map();
    this.recentPatches.clear(); this.patches.clear();
    await this.save();
  }
  dispose(): void { this.abort.abort(); }
  private git(args: string[], accepted?: number[]): Promise<Buffer> { return run(this.root, args, this.abort.signal, accepted); }
  private async head(): Promise<string | null> {
    const value = (await this.git(["rev-parse", "--verify", "HEAD"], [0, 128])).toString().trim();
    return /^[a-f0-9]{40,64}$/.test(value) ? value : null;
  }
  private async readTree(head: string | null): Promise<Map<string, Entry>> {
    return head ? parseEntries((await this.git(["ls-tree", "-r", "-z", "--full-tree", head])).toString()) : new Map();
  }
  private async status(): Promise<Map<string, string>> {
    const status = parseStatus((await this.git(["status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames", "--ignore-submodules=none"])).toString());
    if (status.size > MAX_FILES) throw new Error(`More than ${MAX_FILES} changed files; tracking paused`);
    return status;
  }
  private async index(): Promise<Map<string, Entry>> {
    return parseEntries((await this.git(["ls-files", "--stage", "-z"])).toString(), true);
  }
  private async blob(entry: Entry | undefined): Promise<Snapshot> {
    if (!entry) return missing;
    if (entry.mode === "160000") return { kind: "submodule", key: entry.oid, mode: entry.mode };
    const cacheKey = `${entry.mode}:${entry.oid}`;
    const cached = this.blobs.get(cacheKey);
    if (cached) return cached;
    const size = Number((await this.git(["cat-file", "-s", entry.oid])).toString());
    const value: Snapshot = size > MAX_TEXT ? { kind: "large", key: entry.oid, mode: entry.mode }
      : textSnapshot(await this.git(["cat-file", "blob", entry.oid]), entry.mode);
    this.blobs.set(cacheKey, value);
    return value;
  }
  private async workingFile(path: string, gitState: string): Promise<Snapshot> {
    const absolute = resolve(this.root, path);
    if (isAbsolute(path) || !absolute.startsWith(`${this.root}${sep}`)) throw new Error("Git path outside working tree");
    try {
      // Don't dereference directory symlinks into private files outside the repository.
      const parent = await realpath(dirname(absolute));
      const rel = relative(this.root, parent);
      if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return { kind: "unavailable", mode: "000000", key: `outside:${path}` };
      const stat = await lstat(absolute);
      const mode = stat.isSymbolicLink() ? "120000" : stat.isDirectory() ? "160000" : stat.mode & 0o111 ? "100755" : "100644";
      const stamp = `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}:${mode}:${gitState}`;
      const cached = this.workCache.get(path);
      if (cached?.stamp === stamp) return cached.value;
      let value: Snapshot;
      if (stat.isSymbolicLink()) value = textSnapshot(Buffer.from(await readlink(absolute)), mode);
      else if (stat.isDirectory()) value = { kind: "submodule", mode, key: stamp };
      else if (!stat.isFile()) value = { kind: "unavailable", mode, key: stamp };
      else if (stat.size > MAX_TEXT) value = { kind: "large", mode, key: stamp };
      else {
        const file = await open(absolute, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        try {
          const buffer = Buffer.alloc(MAX_TEXT + 1);
          const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
          value = bytesRead > MAX_TEXT ? { kind: "large", mode, key: stamp } : textSnapshot(buffer.subarray(0, bytesRead), mode);
        } finally { await file.close(); }
      }
      this.workCache.set(path, { stamp, value });
      return value;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT" || (error as NodeJS.ErrnoException).code === "ENOTDIR") return missing;
      throw error;
    }
  }

  private async initialize(): Promise<void> {
    await mkdir(dirname(this.cacheFile), { recursive: true, mode: 0o700 });
    await chmod(dirname(this.cacheFile), 0o700);
    let stored: Baseline | undefined;
    try {
      const stat = await lstat(this.cacheFile);
      if (stat.isSymbolicLink() || stat.size > MAX_OUTPUT) throw new Error("Invalid changes baseline cache");
      stored = JSON.parse(await readFile(this.cacheFile, "utf8")) as Baseline;
      if (stored.version !== 1 || stored.root !== this.root || stored.session !== this.session
        || !Array.isArray(stored.work) || !Array.isArray(stored.index) || typeof stored.created !== "string"
        || !(stored.head === null || /^[a-f0-9]{40,64}$/.test(stored.head))) throw new Error("Invalid changes baseline cache");
      if (stored.recent && (typeof stored.recent.message !== "string" || !Array.isArray(stored.recent.work)
        || !Array.isArray(stored.recent.index) || !(stored.recent.head === null || /^[a-f0-9]{40,64}$/.test(stored.recent.head)))) {
        throw new Error("Invalid changes message checkpoint");
      }
    } catch (error) {
      // Never silently reset a damaged baseline: that would misattribute existing work.
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    if (stored) {
      this.baseline = stored;
      this.work = new Map(stored.work);
      this.initialIndex = new Map(stored.index);
      this.tree = await this.readTree(stored.head);
      if (stored.recent) {
        this.recentTree = stored.recent.head === stored.head ? this.tree : await this.readTree(stored.recent.head);
        this.recentWork = new Map(stored.recent.work);
        this.recentIndex = new Map(stored.recent.index);
      }
      return;
    }
    const head = await this.head();
    this.tree = await this.readTree(head);
    const status = await this.status();
    const index = await this.index();
    let budget = BASELINE_BUDGET;
    const bounded = (value: Snapshot): Snapshot => {
      if (value.text === undefined) return value;
      const bytes = Buffer.byteLength(value.text);
      if (bytes > budget) return { kind: "large", key: value.key, mode: value.mode };
      budget -= bytes;
      return value;
    };
    for (const [path, state] of status) {
      const committed = await this.blob(this.tree.get(path));
      const current = await this.workingFile(path, state);
      const staged = await this.blob(index.get(path));
      if (!same(current, committed)) this.work.set(path, bounded(current));
      if (!same(staged, committed)) this.initialIndex.set(path, bounded(staged));
    }
    if (await this.head() !== head) throw new Error("HEAD changed while capturing baseline; reload to retry");
    this.baseline = { version: 1, root: this.root, session: this.session, created: new Date().toISOString(), head, work: [], index: [] };
    await this.save();
  }

  private async save(): Promise<void> {
    this.baseline.work = [...this.work];
    this.baseline.index = [...this.initialIndex];
    const temporary = `${this.cacheFile}.${process.pid}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify(this.baseline), { mode: 0o600 });
      await rename(temporary, this.cacheFile);
    } finally { await rm(temporary, { force: true }); }
  }

  /** Carry only pre-session edits onto the new HEAD; committed edits stop appearing. */
  private async rebase(head: string | null): Promise<void> {
    const nextTree = await this.readTree(head);
    const rebaseMap = async (source: Map<string, Snapshot>) => {
      const result = new Map<string, Snapshot>();
      for (const [path, excluded] of source) {
        const oldHead = await this.blob(this.tree.get(path));
        const newHead = await this.blob(nextTree.get(path));
        let value = excluded;
        if (!same(oldHead, newHead)) {
          if (same(excluded, newHead)) continue;
          if (excluded.kind === "text" && oldHead.kind === "text" && newHead.kind === "text") {
            const directory = await mkdtemp(join(dirname(this.cacheFile), "merge-"));
            try {
              await Promise.all([newHead.text!, oldHead.text!, excluded.text!].map((text, i) => writeFile(join(directory, `${i}`), text, { mode: 0o600 })));
              // This command reads temporary copies only. Conflicts favor the committed version.
              const data = await this.git(["merge-file", "--stdout", "--ours", join(directory, "0"), join(directory, "1"), join(directory, "2")]);
              value = textSnapshot(data, oldHead.mode === newHead.mode ? excluded.mode : newHead.mode);
            } finally { await rm(directory, { recursive: true, force: true }); }
          } else {
            // Non-text/deletion conflicts cannot be merged safely; prefer the new committed baseline.
            continue;
          }
        }
        if (!same(value, newHead)) result.set(path, value);
      }
      return result;
    };
    const work = await rebaseMap(this.work);
    const index = await rebaseMap(this.initialIndex);
    this.work = work;
    this.initialIndex = index;
    this.tree = nextTree;
    this.baseline.head = head;
    this.patches.clear();
    await this.save();
  }
  /** Checkpoint only dirty contents; unchanged paths resolve lazily from this HEAD.
   * Shares the refresh's status/file reads, and writes only once per user message.
   */
  private async captureRecent(message: string, head: string | null,
    observed: Map<string, { current: Snapshot; staged: Snapshot; committed: Snapshot }>): Promise<void> {
    const recent: RecentBaseline = { message, head, work: [], index: [] };
    // Budget serialized bytes, including escaping, and leave room for the session baseline.
    let budget = Math.max(0, Math.min(4 * 1024 * 1024,
      MAX_OUTPUT - Buffer.byteLength(JSON.stringify({ ...this.baseline, recent: undefined })) - 128 * 1024));
    const bounded = (value: Snapshot): Snapshot => {
      if (value.text === undefined) return value;
      const bytes = Buffer.byteLength(JSON.stringify(value));
      if (bytes > budget) return { kind: "large", key: value.key, mode: value.mode };
      budget -= bytes;
      return value;
    };
    for (const [path, { current, staged, committed }] of observed) {
      if (!same(current, committed)) recent.work.push([path, bounded(current)]);
      if (!same(staged, committed)) recent.index.push([path, bounded(staged)]);
    }
    this.baseline.recent = recent;
    this.recentTree = this.tree;
    this.recentWork = new Map(recent.work);
    this.recentIndex = new Map(recent.index);
    this.recentPatches.clear();
    await this.save();
  }

  async refresh(message?: string): Promise<ChangesSnapshot> {
    const head = await this.head();
    if (head !== this.baseline.head) await this.rebase(head);
    const status = await this.status();
    const index = status.size ? await this.index() : new Map<string, Entry>();
    const changes: Change[] = [];
    const observed = new Map<string, { current: Snapshot; staged: Snapshot; committed: Snapshot }>();
    const add = (path: string, layer: string, state: string, before: Snapshot, after: Snapshot) => {
      const id = `${layer}:${path}`;
      const fingerprint = `${before.mode}:${before.key}:${after.mode}:${after.key}`;
      const previous = this.patches.get(id);
      const change = previous?.fingerprint === fingerprint ? { ...previous, state } : makeChange(path, layer, state, before, after);
      changes.push(change);
    };
    for (const [path, state] of status) {
      const committed = await this.blob(this.tree.get(path));
      const base = this.work.get(path) ?? committed;
      const current = await this.workingFile(path, state);
      const staged = await this.blob(index.get(path));
      observed.set(path, { current, staged, committed });
      if (!same(current, committed) && !same(current, base)) {
        const label = state === "??" ? "new" : state.includes("U") || state === "AA" || state === "DD" ? "conflict"
          : current.kind === "missing" ? "deleted" : state[1] === " " ? "staged" : state[0] !== " " ? "staged + unstaged" : "unstaged";
        add(path, "work", label, base, current);
      }
      // Preserve genuinely new staged content even if the working copy was subsequently reverted.
      // Simply staging pre-existing work is not a new session content change.
      if (!same(staged, committed) && !same(staged, current) && !same(staged, base)
        && !same(staged, this.initialIndex.get(path) ?? committed) && (index.has(path) || state[0] === "D")) {
        add(path, "index", "staged version", base, staged);
      }
      await yieldTurn();
      this.abort.signal.throwIfAborted();
    }
    if (await this.head() !== head) throw new Error("HEAD changed during refresh; retrying");
    if (message !== undefined) await this.captureRecent(message, head, observed);
    if (this.baseline.recent) {
      for (const change of changes) {
        const versions = observed.get(change.path)!;
        const staged = change.id.startsWith("index:");
        const committed = await this.blob(this.recentTree.get(change.path));
        const work = this.recentWork.get(change.path) ?? committed;
        const before = staged ? this.recentIndex.get(change.path) ?? committed : work;
        const after = staged ? versions.staged : versions.current;
        const fingerprint = `${change.fingerprint}:${before.mode}:${before.key}`;
        let cached = this.recentPatches.get(change.id);
        if (cached?.fingerprint !== fingerprint) {
          // Staging contents already present at the prompt isn't a new edit.
          cached = { fingerprint, value: staged && same(after, work) ? undefined
            : recentChange(change, before, after, this.work.get(change.path) ?? versions.committed) };
          this.recentPatches.set(change.id, cached);
        }
        change.recent = cached.value;
        await yieldTurn();
        this.abort.signal.throwIfAborted();
      }
    }
    const ids = new Set(changes.map((change) => change.id));
    for (const id of this.recentPatches.keys()) if (!ids.has(id)) this.recentPatches.delete(id);
    changes.sort((a, b) => a.path.localeCompare(b.path) || a.id.localeCompare(b.id));
    this.patches = new Map(changes.map((change) => [change.id, change]));
    for (const path of this.workCache.keys()) if (!status.has(path)) this.workCache.delete(path);
    // Blob lookups are cheap to refill; bound memory in long-running sessions.
    if (this.blobs.size > 1500) this.blobs.clear();
    return { changes, started: this.started };
  }
}
