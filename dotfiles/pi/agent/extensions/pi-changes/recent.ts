import { diffChars, diffLines } from "diff";
import type { Change, Snapshot } from "./git.ts";
import type { Span } from "./text-spans.ts";

export interface RecentRow { index: number; spans: Span[] }
export interface RecentChange { hunks: number[]; rows: RecentRow[] }
interface Match { before: number; after: number; length: number }
interface Deletion extends Span { at: number }
interface Alignment {
  equal: Match[];
  added: Span[];
  removed: Deletion[];
  deletions: Deletion[];
  uncertain: Span[];
}

/** Line-first alignment, refining only small changed blocks. One shared time budget
 * covers both comparisons. If refinement is too costly, mark gutters, not guessed text.
 */
function align(before: string, after: string, deadline: number): Alignment | undefined {
  const result: Alignment = { equal: [], added: [], removed: [], deletions: [], uncertain: [] };
  if (before === after) {
    result.equal.push({ before: 0, after: 0, length: before.length });
    return result;
  }
  const remaining = () => Math.max(1, Math.ceil(deadline - performance.now()));
  if (performance.now() >= deadline) return undefined;
  const lines = diffLines(before, after, { timeout: remaining(), maxEditLength: 10000 });
  if (!lines) return undefined;
  let oldOffset = 0, newOffset = 0;
  const consume = (part: { value: string; added?: boolean; removed?: boolean }) => {
    const length = part.value.length;
    if (part.added) result.added.push({ start: newOffset, end: newOffset + length });
    else if (part.removed) {
      const deletion = { start: oldOffset, end: oldOffset + length, at: newOffset };
      result.removed.push(deletion); result.deletions.push(deletion);
    } else result.equal.push({ before: oldOffset, after: newOffset, length });
    if (!part.added) oldOffset += length;
    if (!part.removed) newOffset += length;
  };
  for (let i = 0; i < lines.length;) {
    const line = lines[i]!;
    if (!line.added && !line.removed) { consume(line); i++; continue; }
    let oldText = "", newText = "";
    while (i < lines.length && (lines[i]!.added || lines[i]!.removed)) {
      const part = lines[i++]!;
      if (part.removed) oldText += part.value;
      else newText += part.value;
    }
    // Entirely inserted/deleted blocks have exact spans without a character diff.
    const parts = !oldText ? [{ value: newText, added: true }] : !newText ? [{ value: oldText, removed: true }]
      : oldText.length <= 8000 && newText.length <= 8000 && performance.now() < deadline
        ? diffChars(oldText, newText, { timeout: remaining(), maxEditLength: 1024 }) : undefined;
    if (parts) for (const part of parts) consume(part);
    else {
      result.uncertain.push({ start: newOffset, end: newOffset + newText.length });
      result.deletions.push({ start: oldOffset, end: oldOffset + oldText.length, at: newOffset });
      oldOffset += oldText.length; newOffset += newText.length;
    }
  }
  return result;
}

function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
  return starts;
}

/** Sorted, non-overlapping intervals. Avoid scanning the entire file for every row. */
function overlapping<T extends Span>(spans: readonly T[], start: number, end: number): T[] {
  let low = 0, high = spans.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (spans[mid]!.end <= start) low = mid + 1;
    else high = mid;
  }
  const result: T[] = [];
  for (let i = low; i < spans.length && spans[i]!.start < end; i++) result.push(spans[i]!);
  return result;
}

/** Compose prompt deletions through surviving session-base -> prompt characters.
 * Text deleted BEFORE the prompt has no correspondence and must not become gold.
 */
function projectRemoved(equal: Match[], removed: Deletion[]): (Span & { prompt: number })[] {
  const projected: (Span & { prompt: number })[] = [];
  for (const match of equal) {
    for (const span of overlapping(removed, match.after, match.after + match.length)) {
      const start = Math.max(span.start, match.after), end = Math.min(span.end, match.after + match.length);
      projected.push({ start: match.before + start - match.after, end: match.before + end - match.after, prompt: start });
    }
  }
  return projected;
}

/** A three-way projection: session base -> last user message -> current contents.
 * Coordinates are raw source offsets, not displayed columns. The renderer expands
 * only the final visible spans to whole graphemes and sanitized terminal columns.
 */
export function recentChange(change: Change, before: Snapshot, after: Snapshot, base: Snapshot): RecentChange | undefined {
  if (before.key === after.key && before.mode === after.mode) return undefined;
  const recent: RecentChange = { hunks: [], rows: [] };
  const textual = (snapshot: Snapshot) => snapshot.kind === "text" || snapshot.kind === "missing";
  if (!change.hunks.length || !textual(before) || !textual(after)) return recent;
  const deadline = performance.now() + 30;
  const oldText = before.text ?? "", newText = after.text ?? "";
  const delta = align(oldText, newText, deadline);
  if (!delta) return recent;
  const baseText = base.text ?? "";
  const hasRemovedRows = change.rows.some((row) => row.kind === "removed");
  const origin = hasRemovedRows && delta.removed.length && textual(base) ? align(baseText, oldText, deadline) : undefined;
  const removed = projectRemoved(origin?.equal ?? [], delta.removed);
  const currentStarts = lineStarts(newText), baseStarts = lineStarts(baseText);
  const rows = new Map<number, Span[]>(), currentRows = new Map<number, number>();
  const covered: Span[] = [];
  for (const [index, row] of change.rows.entries()) {
    if (row.kind === "hunk" || row.kind === "note") continue;
    const isRemoved = row.kind === "removed";
    const line = isRemoved ? row.oldLine : row.newLine;
    if (line === undefined) continue;
    const starts = isRemoved ? baseStarts : currentStarts;
    const start = starts[line - 1];
    if (start === undefined) continue;
    const end = start + row.text.length;
    const lineEnd = starts[line] ?? (isRemoved ? baseText.length : newText.length);
    const spans = overlapping(isRemoved ? removed : delta.added, start, lineEnd);
    const visible = spans.map((span) => ({ start: Math.max(start, span.start) - start, end: Math.min(end, span.end) - start }))
      .filter((span) => span.end > span.start);
    if (isRemoved) {
      for (const span of overlapping(removed, start, lineEnd)) {
        covered.push({ start: span.prompt + Math.max(start, span.start) - span.start,
          end: span.prompt + Math.min(lineEnd, span.end) - span.start });
      }
    } else currentRows.set(line, index);
    if (spans.length || (!isRemoved && overlapping(delta.uncertain, start, lineEnd).length)) rows.set(index, visible);
  }
  // A deletion of prompt-only text may have no representation on the session's
  // red side. Mark its current-file gap instead of coloring an unrelated neighbor.
  covered.sort((a, b) => a.start - b.start);
  for (const deletion of delta.deletions) {
    let cursor = deletion.start;
    for (const span of overlapping(covered, deletion.start, deletion.end)) {
      if (span.start > cursor) break;
      cursor = Math.max(cursor, span.end);
    }
    if (cursor >= deletion.end) continue;
    let low = 0, high = currentStarts.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (currentStarts[mid]! <= deletion.at) low = mid + 1;
      else high = mid;
    }
    const line = Math.min(low, currentStarts.length - (newText.endsWith("\n") ? 1 : 0));
    const index = currentRows.get(line);
    if (index !== undefined && !rows.has(index)) rows.set(index, []);
  }
  recent.rows = [...rows].sort(([a], [b]) => a - b).map(([index, spans]) => ({ index, spans }));
  let hunk = 0;
  for (const row of recent.rows) {
    while (hunk + 1 < change.hunks.length && change.hunks[hunk + 1]! <= row.index) hunk++;
    if (recent.hunks.at(-1) !== hunk) recent.hunks.push(hunk);
  }
  return recent;
}
