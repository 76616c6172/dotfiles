import { visibleWidth } from "@earendil-works/pi-tui";
import { safeText } from "./safe-text.ts";

/** Half-open UTF-16 offsets in source text (or columns after columnSpans). */
export interface Span { start: number; end: number }
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Sorted source spans become whole-grapheme columns AFTER terminal sanitization. */
export function columnSpans(text: string, spans: readonly Span[]): Span[] {
  if (!spans.length) return [];
  const result: Span[] = [];
  let column = 0, span = 0;
  for (const { segment, index } of graphemes.segment(text)) {
    const end = column + visibleWidth(safeText(segment));
    while (span < spans.length && spans[span]!.end <= index) span++;
    if (end > column && span < spans.length && spans[span]!.start < index + segment.length) {
      const previous = result.at(-1);
      if (previous?.end === column) previous.end = end;
      else result.push({ start: column, end });
    }
    column = end;
  }
  return result;
}
