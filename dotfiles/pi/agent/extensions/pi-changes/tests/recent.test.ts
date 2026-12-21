import assert from "node:assert/strict";
import { test } from "node:test";
import { makeChange, type Snapshot } from "../git.ts";
import { recentChange } from "../recent.ts";
import { columnSpans } from "../text-spans.ts";

const snapshot = (text: string): Snapshot => ({ kind: "text", mode: "100644", key: text, text });
function compare(base: string, prompt: string, current: string) {
  const change = makeChange("file.ts", "work", "unstaged", snapshot(base), snapshot(current));
  change.recent = recentChange(change, snapshot(prompt), snapshot(current), snapshot(base));
  return change;
}
function marked(change: ReturnType<typeof compare>) {
  return (change.recent?.rows ?? []).map(({ index, spans }) => {
    const row = change.rows[index]!;
    return { kind: row.kind, text: row.text, marked: spans.map((span) => row.text.slice(span.start, span.end)).join("") };
  });
}

test("three-way character projection distinguishes old and new edits to the same word", () => {
  const change = compare("const value = 10;\n", "const value = 20;\n", "const value = 21;\n");
  assert.deepEqual(marked(change), [
    { kind: "removed", text: "const value = 10;", marked: "0" },
    { kind: "added", text: "const value = 21;", marked: "1" },
  ]);
  assert.deepEqual(change.recent?.hunks, [0]);
  assert.equal(compare("const value = 10;\n", "const value = 20;\n", "const value = 20;\n").recent, undefined);
});

test("new edits don't recolor older lines or context inside the same hunk", () => {
  const base = "old first\ncontext\nvalue = 10;\n";
  const prompt = "prior first\ncontext\nvalue = 10;\n";
  const change = compare(base, prompt, "prior first\ncontext\nvalue = 11;\n");
  assert.equal(change.hunks.length, 1);
  assert.deepEqual(marked(change), [
    { kind: "removed", text: "value = 10;", marked: "0" },
    { kind: "added", text: "value = 11;", marked: "1" },
  ]);
});

test("prompt-only characters have no false correspondence on the session's removed side", () => {
  assert.deepEqual(marked(compare("const foo;\n", "const bar;\n", "const baz;\n")), [
    { kind: "added", text: "const baz;", marked: "z" },
  ]);
  assert.deepEqual(marked(compare("const value = 10;\n", "const value = 20;\n", "const value = 2;\n")), [
    { kind: "removed", text: "const value = 10;", marked: "0" },
  ]);
});

test("a later single-character edit in a newly added file doesn't repaint the file", () => {
  assert.deepEqual(marked(compare("", "first\nvalue = 10;\nlast\n", "first\nvalue = 11;\nlast\n")), [
    { kind: "added", text: "value = 11;", marked: "1" },
  ]);
});

test("line-first alignment preserves precise characters through adjacent insertion and replacement", () => {
  const change = compare("a\nvalue = 10;\nz\n", "a\nvalue = 10;\nz\n", "a\ninserted\nvalue = 11;\nz\n");
  assert.deepEqual(marked(change), [
    { kind: "removed", text: "value = 10;", marked: "0" },
    { kind: "added", text: "inserted", marked: "inserted" },
    { kind: "added", text: "value = 11;", marked: "1" },
  ]);
});

test("visible deletions color only deleted text, without an extra marker on the next context line", () => {
  const base = "keep\ndelete me\nlast\n";
  assert.deepEqual(marked(compare(base, base, "keep\nlast\n")), [
    { kind: "removed", text: "delete me", marked: "delete me" },
  ]);
  assert.deepEqual(marked(compare("old\n", "old\n", "")), [
    { kind: "removed", text: "old", marked: "old" },
  ]);
});

test("deleting prompt-only text uses an honest gutter-only gap marker", () => {
  assert.deepEqual(marked(compare("a\nc\n", "A\nb\nc\n", "A\nc\n")), [
    { kind: "context", text: "c", marked: "" },
  ]);
  assert.deepEqual(marked(compare("original\n", "abc\n", "ac\n")), [
    { kind: "added", text: "ac", marked: "" },
  ]);
});

test("newline-only edits mark a gutter, never invented character spans", () => {
  const change = compare("base\n", "abc", "abc\n");
  assert.deepEqual(marked(change), [{ kind: "added", text: "abc", marked: "" }]);
});

test("changed tabs, CRLF, controls and Unicode map to sanitized whole-grapheme columns", () => {
  assert.deepEqual(columnSpans("a\tb", [{ start: 1, end: 2 }]), [{ start: 1, end: 3 }]);
  assert.deepEqual(columnSpans("a\rb", [{ start: 2, end: 3 }]), [{ start: 1, end: 2 }]);
  assert.deepEqual(columnSpans("a\x1bb", [{ start: 1, end: 2 }]), [{ start: 1, end: 2 }]);
  for (const [before, after, expected] of [["é", "è", { start: 0, end: 1 }],
    ["👩‍💻", "👨‍💻", { start: 0, end: 2 }], ["界", "語", { start: 0, end: 2 }]] as const) {
    const change = compare(`${before}\r\n`, `${before}\r\n`, `${after}\r\n`);
    const added = change.recent!.rows.find((row) => change.rows[row.index]!.kind === "added")!;
    assert.deepEqual(columnSpans(change.rows[added.index]!.text, added.spans), [expected]);
  }
});

test("oversized changed blocks get gutter-only cues rather than guessed whole-line tints", () => {
  const prompt = "a".repeat(8100) + "0\n";
  const current = "a".repeat(8100) + "1\n";
  const change = compare(prompt, prompt, current);
  assert.equal(change.recent?.rows.length, 1);
  assert.equal(change.rows[change.recent!.rows[0]!.index]!.kind, "added");
  assert.deepEqual(change.recent?.rows[0]?.spans, []);
});

test("capped previews annotate only their available source rows", () => {
  const current = Array.from({ length: 4500 }, (_, i) => `new ${i}\n`).join("");
  const change = compare("", "", current);
  assert.equal(change.limited, true);
  assert.equal(change.recent?.rows.length, 3999);
  assert.ok(change.recent!.rows.every(({ index, spans }) => index < 4000 && spans.length === 1));
});
