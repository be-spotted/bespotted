// The phone card row's geometry (webapp/src/styles/feedCarousel.css): the
// card in view sits on the 16px gutter and about 40px of the next card peeks
// in; the last card lines up with the right gutter; a feed with one post
// shows one full-width card. Cards are at most a phone wide (420px).
export const CARD_GUTTER = 16;
export const CARD_GAP = 8;
export const CARD_PEEK = 40;
export const CARD_MAX_WIDTH = 420;

export type CardRowLayout = { cardWidth: number; interval: number; offsets: number[] };

export function cardRowLayout(rowWidth: number, count: number): CardRowLayout {
  const inner = Math.max(0, rowWidth - CARD_GUTTER * 2);
  const cardWidth = Math.min(CARD_MAX_WIDTH, count === 1 ? inner : Math.max(0, inner - CARD_PEEK + CARD_GAP));
  const interval = cardWidth + CARD_GAP;
  const content = CARD_GUTTER * 2 + count * cardWidth + Math.max(0, count - 1) * CARD_GAP;
  const end = Math.max(0, content - rowWidth);
  const offsets = Array.from({ length: count }, (_, index) => Math.min(index * interval, end));
  return { cardWidth, interval, offsets };
}

// The card whose stop is nearest the scroll position.
export function cardIndexAt(offsets: readonly number[], x: number) {
  let best = 0;
  let bestGap = Infinity;
  offsets.forEach((offset, index) => {
    const gap = Math.abs(offset - x);
    if (gap < bestGap) {
      best = index;
      bestGap = gap;
    }
  });
  return best;
}

// Where the row stops after the finger lifts: the next stop in the direction
// it was moving, as a snapping row with interval momentum off does, or the
// nearest stop when it was let go at rest.
export function cardIndexOnRelease(offsets: readonly number[], startX: number, releaseX: number, flung: boolean) {
  if (!offsets.length) return 0;
  const moved = releaseX - startX;
  if (!flung || Math.abs(moved) < 1) return cardIndexAt(offsets, releaseX);
  if (moved > 0) {
    const next = offsets.findIndex((offset) => offset >= releaseX);
    return next === -1 ? offsets.length - 1 : next;
  }
  for (let index = offsets.length - 1; index >= 0; index -= 1) {
    if (offsets[index] <= releaseX) return index;
  }
  return 0;
}

// The card to keep in view when the list behind the row changes: the same
// post where it is still in the list, else the card nearest where it was.
export function cardIndexAfterChange(ids: readonly string[], keptId: string | null, previousIndex: number) {
  if (!ids.length) return 0;
  const kept = keptId ? ids.indexOf(keptId) : -1;
  return kept >= 0 ? kept : Math.min(Math.max(0, previousIndex), ids.length - 1);
}
