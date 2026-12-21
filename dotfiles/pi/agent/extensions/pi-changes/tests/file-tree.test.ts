import assert from "node:assert/strict";
import { test } from "node:test";
import { buildFileTree } from "../file-tree.ts";
import type { Change } from "../git.ts";

const file = (path: string, side = "work") => ({ id: `${side}:${path}`, path }) as Change;

test("compact tree groups directories, compresses chains and aligns sibling basenames", () => {
  const tree = buildFileTree([
    file("package.json"), file("src/hooks/useSession.ts"), file("src/components/Dialog.tsx"),
    file("tests/unit/session.test.ts"), file("src/App.tsx"), file("src/components/Button.tsx"),
  ]);
  assert.deepEqual(tree.rows, [
    { kind: "directory", name: "src/", depth: 0 },
    { kind: "directory", name: "components/", depth: 1 },
    { kind: "file", name: "Button.tsx", depth: 2, fileIndex: 0 },
    { kind: "file", name: "Dialog.tsx", depth: 2, fileIndex: 1 },
    { kind: "directory", name: "hooks/", depth: 1 },
    { kind: "file", name: "useSession.ts", depth: 2, fileIndex: 2 },
    { kind: "file", name: "App.tsx", depth: 1, fileIndex: 3 },
    { kind: "directory", name: "tests/unit/", depth: 0 },
    { kind: "file", name: "session.test.ts", depth: 1, fileIndex: 4 },
    { kind: "file", name: "package.json", depth: 0, fileIndex: 5 },
  ]);
  assert.deepEqual(tree.fileRows, [2, 3, 5, 6, 8, 9]);
  assert.equal(tree.files.length, 6, "directory rows are not files");
});

test("directory chains stop at branches and directories containing changed files", () => {
  const tree = buildFileTree([file("a/b/c/one.ts"), file("a/b/own.ts"), file("a/b/d/e/two.ts")]);
  assert.deepEqual(tree.rows.filter(row => row.kind === "directory").map(row => [row.name, row.depth]),
    [["a/b/", 0], ["c/", 1], ["d/e/", 1]]);
  assert.deepEqual(tree.files.map(file => file.path), ["a/b/c/one.ts", "a/b/d/e/two.ts", "a/b/own.ts"]);
});

test("ordering is deterministic, natural and keeps staged versions beside their worktree file", () => {
  const changes = [file("src/file10.ts"), file("src/file2.ts", "index"), file("src/file2.ts"), file("src/file1.ts")];
  const original = [...changes];
  const tree = buildFileTree(changes);
  assert.deepEqual(tree.files.map(file => file.id), ["work:src/file1.ts", "work:src/file2.ts", "index:src/file2.ts", "work:src/file10.ts"]);
  assert.deepEqual(buildFileTree([...changes].reverse()), tree);
  assert.deepEqual(changes, original, "does not reorder the tracker's snapshot");
  for (const [index, row] of tree.fileRows.entries()) {
    assert.equal(tree.rows[row]?.kind, "file");
    assert.equal((tree.rows[row] as { fileIndex: number }).fileIndex, index);
    assert.ok(changes.includes(tree.files[index]!));
  }
});

test("raw path identity survives Unicode, unsafe names, and file-to-directory replacements", () => {
  const changes = [file("src/a"), file("src/a/界👩‍💻é.ts"), file("bad\x1b[2J/name\n.ts"), file(".gitignore")];
  const tree = buildFileTree(changes);
  assert.equal(tree.files.length, changes.length);
  assert.deepEqual(new Set(tree.files.map(file => file.path)), new Set(changes.map(file => file.path)));
  assert.ok(tree.rows.some(row => row.kind === "directory" && row.name === "bad\x1b[2J/"));
  assert.ok(tree.rows.some(row => row.kind === "file" && row.name === "界👩‍💻é.ts"));
});

test("empty and deeply nested single-file trees stay compact", () => {
  assert.deepEqual(buildFileTree([]), { rows: [], files: [], fileRows: [] });
  const path = "nested/".repeat(200) + "file.ts";
  const tree = buildFileTree([file(path)]);
  assert.equal(tree.rows.length, 2);
  assert.deepEqual(tree.rows[1], { kind: "file", name: "file.ts", depth: 1, fileIndex: 0 });
});
