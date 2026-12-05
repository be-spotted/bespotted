// A row's box, measured from the top edge of the list's viewport.
export type RowBox = { id: string; top: number; bottom: number };

export type ScrollAnchor = { id: string; offset: number };

// Below this the list counts as not scrolled, and it stays at the top.
const AT_TOP_PX = 1;

// The row the reader is on: the one under the pointer or focused, else the
// first row still in view at the top of a scrolled list. A list at the top has
// none, so new rows there show at the top.
export function pickAnchor(
  boxes: readonly RowBox[],
  { scrollTop, preferred, stays }: { scrollTop: number; preferred: string | null; stays: (id: string) => boolean },
): ScrollAnchor | null {
  const held = preferred ? boxes.find((box) => box.id === preferred && stays(box.id)) : undefined;
  if (held) return { id: held.id, offset: held.top };
  if (scrollTop <= AT_TOP_PX) return null;
  const first = boxes.find((box) => box.bottom > 0 && stays(box.id));
  return first ? { id: first.id, offset: first.top } : null;
}

// The scroll position that puts the anchor back where it was.
export function anchoredScrollTop(scrollTop: number, anchor: ScrollAnchor, offsetNow: number, maxScrollTop: number) {
  return Math.min(Math.max(0, scrollTop + offsetNow - anchor.offset), Math.max(0, maxScrollTop));
}

// A row that comes or goes moves only when the reader can see it and it is
// below the anchor; elsewhere it changes at once and the anchor covers it.
export function rowMoves(box: RowBox, viewportHeight: number, aboveAnchor: boolean) {
  return !aboveAnchor && box.bottom > 0 && box.top < viewportHeight;
}
