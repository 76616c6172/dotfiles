import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rename, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { GitChanges, parseStatus } from "../git.ts";

async function fixture(t: TestContext, committed = true) {
  const base = await mkdtemp(join(tmpdir(), "pi-changes-test-"));
  const root = join(base, "repo"), cache = join(base, "cache");
  await mkdir(root);
  const git = (...args: string[]) => execFileSync("git", ["-C", root, ...args], {
    encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
  git("init", "-b", "main");
  git("config", "user.name", "Test"); git("config", "user.email", "test@example.invalid");
  const put = async (path: string, value: string | Buffer) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), value); };
  await put("file.txt", "one\ntwo\nthree\n");
  if (committed) { git("add", "."); git("commit", "-qm", "initial"); }
  const trackers: GitChanges[] = [];
  t.after(async () => { trackers.forEach((tracker) => tracker.dispose()); await rm(base, { recursive: true, force: true }); });
  const open = async (session = "session-one", cwd = root) => {
    const tracker = await GitChanges.open(cwd, session, cache);
    assert.ok(tracker); trackers.push(tracker); return tracker;
  };
  return { root, base, cache, put, git, open };
}

test("starts quiet; excludes existing dirty hunks, including after reload", async (t) => {
  const f = await fixture(t);
  await f.put("file.txt", "existing\ntwo\nthree\n");
  const tracker = await f.open();
  assert.deepEqual((await tracker.refresh()).changes, []);
  await f.put("file.txt", "existing\ntwo\nsession\n");
  const [change] = (await tracker.refresh()).changes;
  assert.equal(change?.added, 1); assert.equal(change?.removed, 1);
  assert.equal(change?.rows.some((r) => r.kind === "removed" && r.text === "one"), false);
  const resumed = await f.open();
  assert.deepEqual((await resumed.refresh()).changes, (await tracker.refresh()).changes);
  assert.equal((await stat(tracker.cacheFile)).mode & 0o777, 0o600);
  assert.equal((await stat(f.cache)).mode & 0o777, 0o700);
});

test("tracks external edits, untracked files, deletes, and ignores ignored files", async (t) => {
  const f = await fixture(t);
  await f.put(".gitignore", "ignored/\n");
  await f.put("old-untracked.txt", "existing\n");
  const tracker = await f.open();
  await f.put("new file.txt", "hello\nworld\n");
  await f.put("old-untracked.txt", "existing\nnew\n");
  await f.put("ignored/private.txt", "never show\n");
  await rm(join(f.root, "file.txt"));
  const changes = (await tracker.refresh()).changes;
  assert.deepEqual(changes.map((c) => c.path), ["file.txt", "new file.txt", "old-untracked.txt"]);
  assert.equal(changes[0]?.removed, 3);
  assert.equal(changes[1]?.added, 2);
  assert.equal(changes[2]?.added, 1);
});

test("staging pre-existing work isn't a new content change", async (t) => {
  const f = await fixture(t);
  await f.put("file.txt", "preexisting\n");
  const tracker = await f.open();
  f.git("add", ".");
  assert.deepEqual((await tracker.refresh()).changes, []);
  await f.put("file.txt", "new content\n"); f.git("add", ".");
  const changes = (await tracker.refresh()).changes;
  assert.equal(changes.length, 1); assert.equal(changes[0]?.state, "staged");
  assert.equal(changes[0]?.rows.find((r) => r.kind === "removed")?.text, "preexisting");
});

test("keeps staged changes when the working copy is reverted", async (t) => {
  const f = await fixture(t);
  const tracker = await f.open();
  await f.put("file.txt", "new staged content\n"); f.git("add", ".");
  await f.put("file.txt", "one\ntwo\nthree\n");
  const changes = (await tracker.refresh()).changes;
  assert.equal(changes.length, 1); assert.equal(changes[0]?.state, "staged version");
  assert.equal(changes[0]?.added, 1); assert.equal(changes[0]?.removed, 3);
});

test("keeps a staged deletion when the working file is recreated", async (t) => {
  const f = await fixture(t);
  const tracker = await f.open();
  f.git("rm", "file.txt"); await f.put("file.txt", "one\ntwo\nthree\n");
  const changes = (await tracker.refresh()).changes;
  assert.equal(changes.length, 1); assert.equal(changes[0]?.removed, 3);
});

test("partial staging produces distinct working and staged versions without duplicate files", async (t) => {
  const f = await fixture(t);
  const tracker = await f.open();
  await f.put("file.txt", "staged\ntwo\nthree\n"); f.git("add", ".");
  await f.put("file.txt", "staged\ntwo\nunstaged\n");
  const changes = (await tracker.refresh()).changes;
  assert.equal(changes.length, 2);
  assert.equal(new Set(changes.map((c) => c.path)).size, 1);
  assert.ok(changes.some((c) => c.state === "staged version"));
});

test("commit removes committed hunks but keeps uncommitted work in the same file", async (t) => {
  const f = await fixture(t);
  const tracker = await f.open();
  await f.put("file.txt", "committed\ntwo\nthree\n"); f.git("add", ".");
  await f.put("file.txt", "committed\ntwo\nstill dirty\n");
  f.git("commit", "-qm", "partial");
  const [change] = (await tracker.refresh()).changes;
  assert.equal(change?.added, 1); assert.equal(change?.removed, 1);
  assert.equal(change?.rows.find((r) => r.kind === "added")?.text, "still dirty");
  f.git("add", "."); f.git("commit", "-qm", "finish");
  assert.deepEqual((await tracker.refresh()).changes, []);
});

test("carries pre-session dirty hunks across commits to other hunks", async (t) => {
  const f = await fixture(t);
  const lines = Array.from({ length: 20 }, (_, i) => `line ${i}`).join("\n") + "\n";
  await f.put("file.txt", lines); f.git("add", "."); f.git("commit", "-qm", "long file");
  await f.put("file.txt", lines.replace("line 1\n", "preexisting\n"));
  const tracker = await f.open();
  const staged = lines.replace("line 18\n", "committed\n");
  await f.put("file.txt", staged); f.git("add", ".");
  await f.put("file.txt", staged.replace("line 1\n", "preexisting\n").replace("line 10\n", "session\n"));
  f.git("commit", "-qm", "other hunk");
  const [change] = (await tracker.refresh()).changes;
  assert.equal(change?.added, 1); assert.equal(change?.removed, 1);
  assert.equal(change?.rows.find((r) => r.kind === "added")?.text, "session");
});

test("same-line committed changes supersede an excluded pre-session edit", async (t) => {
  const f = await fixture(t);
  await f.put("file.txt", "old dirty\ntwo\nthree\n");
  const tracker = await f.open();
  await f.put("file.txt", "new committed\ntwo\nthree\n"); f.git("add", "."); f.git("commit", "-qm", "overwrite");
  await f.put("file.txt", "new committed\ntwo\nnew dirty\n");
  const [change] = (await tracker.refresh()).changes;
  assert.equal(change?.added, 1); assert.equal(change?.removed, 1);
});

test("supports unborn repositories and first commits", async (t) => {
  const f = await fixture(t, false);
  const tracker = await f.open();
  await f.put("file.txt", "one\ntwo\nthree\nnew\n");
  assert.equal((await tracker.refresh()).changes[0]?.added, 1);
  f.git("add", "."); f.git("commit", "-qm", "first");
  assert.deepEqual((await tracker.refresh()).changes, []);
});

test("renames are honest delete/add pairs; empty files and mode-only edits remain visible", async (t) => {
  const f = await fixture(t);
  const tracker = await f.open();
  await rename(join(f.root, "file.txt"), join(f.root, "renamed.txt"));
  await f.put("empty.txt", "");
  const changes = (await tracker.refresh()).changes;
  assert.deepEqual(changes.map((c) => c.path), ["empty.txt", "file.txt", "renamed.txt"]);
  assert.match(changes[0]!.rows[0]!.text, /Empty file added/);
  f.git("add", "."); f.git("commit", "-qm", "rename");
  await chmod(join(f.root, "renamed.txt"), 0o755);
  assert.match((await tracker.refresh()).changes[0]!.rows[0]!.text, /Mode 100644 → 100755/);
});

test("binary and large files have safe explicit summaries", async (t) => {
  const f = await fixture(t);
  const tracker = await f.open();
  await f.put("binary", Buffer.from([0, 1, 2, 3]));
  await f.put("large", "x".repeat(300_000));
  const changes = (await tracker.refresh()).changes;
  assert.equal(changes.length, 2);
  assert.ok(changes.every((c) => c.limited && c.added === 0));
  assert.match(changes[0]!.rows[0]!.text, /Binary/);
  assert.match(changes[1]!.rows[0]!.text, /Large/);
});

test("symlinks display their targets, never read the linked content", async (t) => {
  const f = await fixture(t);
  const tracker = await f.open();
  await writeFile(join(f.base, "secret"), "must not read\n");
  await symlink(join(f.base, "secret"), join(f.root, "link"));
  const [change] = (await tracker.refresh()).changes;
  assert.equal(change?.path, "link");
  assert.ok(change?.rows.some((r) => r.text === join(f.base, "secret")));
  assert.equal(change?.rows.some((r) => r.text.includes("must not read")), false);
});

test("handles literal unusual paths, including newlines and pathspec syntax", async (t) => {
  const f = await fixture(t);
  const tracker = await f.open();
  for (const name of [":(glob)*", "-option", "tab\tname", "line\nbreak", "界.ts"]) await f.put(name, "content\n");
  assert.equal((await tracker.refresh()).changes.length, 5);
  assert.deepEqual([...parseStatus("?? line\nbreak\0 M tab\tname\0")], [["line\nbreak", "??"], ["tab\tname", " M"]]);
});

test("doesn't write Git's index, refs, or working files", async (t) => {
  const f = await fixture(t);
  const tracker = await f.open();
  await f.put("file.txt", "edited\n");
  const index = await readFile(join(f.root, ".git", "index"));
  const refs = f.git("show-ref");
  await tracker.refresh(); await tracker.refresh();
  assert.deepEqual(await readFile(join(f.root, ".git", "index")), index);
  assert.equal(f.git("show-ref"), refs);
  assert.equal(await readFile(join(f.root, "file.txt"), "utf8"), "edited\n");
});

test("works from subdirectories and linked worktrees", async (t) => {
  const f = await fixture(t);
  const worktree = join(f.base, "linked");
  f.git("worktree", "add", "-b", "other", worktree);
  await mkdir(join(worktree, "sub"));
  const tracker = await f.open("linked-session", join(worktree, "sub"));
  await writeFile(join(worktree, "file.txt"), "linked change\n");
  assert.equal((await tracker.refresh()).changes[0]?.added, 1);
});

test("separate sessions have separate baselines; corrupted caches fail closed", async (t) => {
  const f = await fixture(t);
  const first = await f.open();
  await f.put("file.txt", "new edit\n");
  const second = await f.open("another-session");
  assert.equal((await first.refresh()).changes.length, 1);
  assert.equal((await second.refresh()).changes.length, 0);
  await writeFile(first.cacheFile, "not json");
  await assert.rejects(() => f.open());
});

test("non-repositories don't create tracking state", async (t) => {
  const base = await mkdtemp(join(tmpdir(), "pi-changes-nogit-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  assert.equal(await GitChanges.open(base, "none", join(base, "cache")), undefined);
});


test("message checkpoints isolate new hunks from older edits and line-number shifts", async (t) => {
  const f = await fixture(t);
  const original = Array.from({ length: 80 }, (_, i) => `line ${i + 1}\n`);
  await f.put("file.txt", original.join("")); f.git("add", "."); f.git("commit", "-qm", "long file");
  const tracker = await f.open();
  await tracker.refresh("first message");
  const previous = [...original]; previous[39] = "older edit\n";
  await f.put("file.txt", previous.join(""));
  assert.deepEqual((await tracker.refresh()).changes[0]?.recent?.hunks, [0]);
  const checkpoint = await tracker.refresh("second message");
  assert.equal(checkpoint.changes[0]?.recent, undefined);
  const current = [...previous]; current[64] = "latest replacement\n";
  current.splice(5, 0, "inserted above\n", "another insertion\n");
  await f.put("file.txt", current.join(""));
  const [change] = (await tracker.refresh()).changes;
  assert.equal(change?.hunks.length, 3);
  assert.deepEqual(change?.recent?.hunks, [0, 2], "shifted older hunk stays quiet");
  assert.strictEqual((await tracker.refresh()).changes[0]?.recent, change?.recent, "unchanged polls reuse annotation objects");
  const resumed = await f.open();
  assert.equal(resumed.recentMessage, "second message");
  assert.deepEqual((await resumed.refresh()).changes, (await tracker.refresh()).changes);
  await tracker.refresh("third message");
  assert.equal((await tracker.refresh()).changes[0]?.recent, undefined);
  assert.deepEqual(checkpoint.changes[0]?.recent, undefined, "published snapshots are not mutated");
});

test("prompt capture reads fresh files, preserves prior dirty edits, and net reversions clear highlights", async (t) => {
  const f = await fixture(t);
  await f.put("file.txt", "pre-session\ntwo\nthree\n");
  const tracker = await f.open();
  await tracker.refresh("one");
  await f.put("file.txt", "pre-session\nfirst edit\nthree\n");
  // No intervening poll: capture must not use the last published UI snapshot.
  const reset = await tracker.refresh("two");
  assert.equal(reset.changes.length, 1); assert.equal(reset.changes[0]?.recent, undefined);
  await f.put("file.txt", "pre-session\nfirst edit\nlatest\n");
  assert.deepEqual((await tracker.refresh()).changes[0]?.recent?.hunks, [0]);
  await f.put("file.txt", "pre-session\nfirst edit\nthree\n");
  assert.equal((await tracker.refresh()).changes[0]?.recent, undefined);
});

test("pure deletions, deletion gaps at EOF, and entirely deleted files mark the right hunks", async (t) => {
  const f = await fixture(t);
  const original = Array.from({ length: 60 }, (_, i) => `line ${i + 1}\n`);
  await f.put("file.txt", original.join("")); f.git("add", "."); f.git("commit", "-qm", "long file");
  const tracker = await f.open();
  const prior = [...original]; prior[9] = "old edit\n";
  await f.put("file.txt", prior.join("")); await tracker.refresh("prompt");
  await f.put("file.txt", prior.slice(0, -1).join(""));
  const [deletedEnd] = (await tracker.refresh()).changes;
  assert.equal(deletedEnd?.hunks.length, 2);
  assert.deepEqual(deletedEnd?.recent?.hunks, [1]);
  const current = [...prior]; current.splice(35, 1);
  await f.put("file.txt", current.join(""));
  assert.deepEqual((await tracker.refresh()).changes[0]?.recent?.hunks, [1]);
  await rm(join(f.root, "file.txt"));
  assert.deepEqual((await tracker.refresh()).changes[0]?.recent?.hunks, [0]);
});

test("staging older contents and switching to an index-only view don't invent recent edits", async (t) => {
  const f = await fixture(t);
  const tracker = await f.open();
  await f.put("file.txt", "earlier edit\n");
  await tracker.refresh("prompt");
  f.git("add", ".");
  assert.equal((await tracker.refresh()).changes[0]?.recent, undefined);
  await f.put("file.txt", "one\ntwo\nthree\n");
  const indexOnly = (await tracker.refresh()).changes;
  assert.equal(indexOnly[0]?.id, "index:file.txt");
  assert.equal(indexOnly[0]?.recent, undefined);
  await f.put("file.txt", "new staged version\n"); f.git("add", ".");
  await f.put("file.txt", "one\ntwo\nthree\n");
  assert.deepEqual((await tracker.refresh()).changes[0]?.recent?.hunks, [0]);
});

test("commits shift the session baseline without making unchanged old hunks recent", async (t) => {
  const f = await fixture(t);
  const original = Array.from({ length: 60 }, (_, i) => `line ${i + 1}\n`);
  await f.put("file.txt", original.join("")); f.git("add", "."); f.git("commit", "-qm", "long file");
  const tracker = await f.open();
  const committed = [...original]; committed.splice(5, 0, "staged insertion\n");
  await f.put("file.txt", committed.join("")); f.git("add", ".");
  const prior = [...committed]; prior[41] = "older unstaged edit\n";
  await f.put("file.txt", prior.join("")); await tracker.refresh("prompt");
  f.git("commit", "-qm", "partial commit");
  const [quiet] = (await tracker.refresh()).changes;
  assert.equal(quiet?.hunks.length, 1); assert.equal(quiet?.recent, undefined);
  const current = [...prior]; current[55] = "new after commit\n";
  await f.put("file.txt", current.join(""));
  assert.deepEqual((await tracker.refresh()).changes[0]?.recent?.hunks, [1]);
  const resumed = await f.open();
  assert.deepEqual((await resumed.refresh()).changes[0]?.recent?.hunks, [1]);
});

test("new, binary, empty and metadata-only files retain file-level recency", async (t) => {
  const f = await fixture(t);
  const tracker = await f.open(); await tracker.refresh("prompt");
  await f.put("new.txt", "hello\n");
  await f.put("empty", "");
  await f.put("binary", Buffer.from([0, 1, 2]));
  await chmod(join(f.root, "file.txt"), 0o755);
  const changes = (await tracker.refresh()).changes;
  assert.equal(changes.length, 4);
  for (const change of changes) {
    assert.deepEqual(change.recent?.hunks, change.path === "new.txt" ? [0] : []);
  }
  await tracker.refresh("next");
  assert.ok((await tracker.refresh()).changes.every((change) => !change.recent));
  await tracker.forgetRecent();
  await f.put("new.txt", "another edit\n");
  assert.equal(tracker.recentMessage, undefined);
  assert.ok((await tracker.refresh()).changes.every((change) => !change.recent));
});
