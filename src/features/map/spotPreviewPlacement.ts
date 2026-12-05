export const SPOT_PREVIEW_MAX_COUNT = 10;

export type SpotPreviewCandidate = {
  id: string;
  x: number;
  y: number;
  // This candidate's own width, when it is narrower than size.width.
  width?: number;
  selected?: boolean;
  meetupSoon?: boolean;
  // A pin that gets no note, but that other notes still keep clear of.
  noteless?: boolean;
};

export type SpotPreviewViewport = {
  width: number;
  height: number;
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
};

export type SpotPreviewSize = {
  width: number;
  height: number;
  // Distance from the dot center to the card's bottom edge.
  lift: number;
  dotRadius?: number;
};

// A point the cards must not cover, with a square radius or a box.
export type SpotPreviewObstacle = {
  x: number;
  y: number;
  radius?: number;
  halfWidth?: number;
  halfHeight?: number;
};

type Box = { left: number; top: number; right: number; bottom: number };

const CARD_MARGIN = 6;
const DOT_RADIUS = 16;

export type SpotPreviewPlacement = { id: string; shiftX: number };

// The card may slide sideways to stay on screen, as long as its pointer can
// still reach the dot.
const POINTER_REACH = 24;

const cardBox = (
  candidate: SpotPreviewCandidate,
  size: SpotPreviewSize,
  viewport: SpotPreviewViewport,
): Box & { shiftX: number } => {
  const minLeft = viewport.left ?? 0;
  const maxRight = viewport.width - (viewport.right ?? 0);
  const width = candidate.width ?? size.width;
  const maxShift = Math.max(0, width / 2 - POINTER_REACH);
  let shiftX = 0;
  if (candidate.x - width / 2 < minLeft) shiftX = minLeft - (candidate.x - width / 2);
  if (candidate.x + width / 2 > maxRight) shiftX = maxRight - (candidate.x + width / 2);
  shiftX = Math.max(-maxShift, Math.min(maxShift, shiftX));
  return {
    left: candidate.x - width / 2 + shiftX,
    top: candidate.y - size.lift - size.height,
    right: candidate.x + width / 2 + shiftX,
    bottom: candidate.y - size.lift,
    shiftX,
  };
};

const overlaps = (a: Box, b: Box) =>
  a.left < b.right + CARD_MARGIN &&
  b.left < a.right + CARD_MARGIN &&
  a.top < b.bottom + CARD_MARGIN &&
  b.top < a.bottom + CARD_MARGIN;

const coversDot = (
  box: Box,
  x: number,
  y: number,
  halfWidth: number = DOT_RADIUS,
  halfHeight = halfWidth,
) =>
  x + halfWidth > box.left &&
  x - halfWidth < box.right &&
  y + halfHeight > box.top &&
  y - halfHeight < box.bottom;

const insideViewport = (box: Box, viewport: SpotPreviewViewport) =>
  box.left >= (viewport.left ?? 0) &&
  box.top >= (viewport.top ?? 0) &&
  box.right <= viewport.width - (viewport.right ?? 0) &&
  box.bottom <= viewport.height - (viewport.bottom ?? 0);

// Picks which lone spots get a preview card. The selected spot goes first,
// then meetups starting soon, then spots nearest the visible center. A card
// is skipped when it would leave the viewport, overlap a placed card or hide
// another spot's dot or an obstacle (your location, a cluster), so a dense
// area falls back to plain dots.
export function placeSpotPreviews(
  candidates: SpotPreviewCandidate[],
  viewport: SpotPreviewViewport,
  size: SpotPreviewSize,
  obstacles: SpotPreviewObstacle[] = [],
  maxCount = SPOT_PREVIEW_MAX_COUNT,
): SpotPreviewPlacement[] {
  const centerX =
    ((viewport.left ?? 0) + viewport.width - (viewport.right ?? 0)) / 2;
  const centerY =
    ((viewport.top ?? 0) + viewport.height - (viewport.bottom ?? 0)) / 2;
  const rank = (candidate: SpotPreviewCandidate) =>
    candidate.selected ? 0 : candidate.meetupSoon ? 1 : 2;
  const ordered = [...candidates].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      Math.hypot(a.x - centerX, a.y - centerY) -
        Math.hypot(b.x - centerX, b.y - centerY) ||
      a.id.localeCompare(b.id),
  );
  const placed: Box[] = [];
  const placements: SpotPreviewPlacement[] = [];
  for (const candidate of ordered) {
    if (placements.length >= maxCount) break;
    if (candidate.noteless) continue;
    const box = cardBox(candidate, size, viewport);
    if (!candidate.selected && !insideViewport(box, viewport)) continue;
    if (placed.some((other) => overlaps(box, other))) continue;
    const hidesDot =
      candidates.some(
        (other) => other.id !== candidate.id && coversDot(box, other.x, other.y, size.dotRadius),
      ) ||
      obstacles.some((point) =>
        coversDot(
          box,
          point.x,
          point.y,
          point.halfWidth ?? point.radius,
          point.halfHeight ?? point.radius,
        ),
      );
    if (hidesDot && !candidate.selected) continue;
    placed.push(box);
    placements.push({ id: candidate.id, shiftX: box.shiftX });
  }
  return placements;
}
