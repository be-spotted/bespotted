// The photo viewer's gesture rules, as plain numbers so they run on the UI
// thread and in tests. A box is the screen the photo is drawn in.
export const MAX_ZOOM = 4;
export const DOUBLE_TAP_ZOOM = 2.5;
// A sideways swipe this far (a quarter of the screen) or this fast turns the page.
export const PAGE_SWIPE_SHARE = 0.25;
export const PAGE_FLING_SPEED = 500;
// A drag down this far or this fast closes the viewer.
export const DISMISS_DISTANCE = 120;
export const DISMISS_SPEED = 800;
// Past the first or last photo the row follows the finger at this share.
export const EDGE_RESISTANCE = 0.3;

export type Box = { width: number; height: number };

export function clampZoom(value: number) {
  "worklet";
  return Math.min(MAX_ZOOM, Math.max(1, value));
}

// How far a zoomed photo may move before its edge leaves the screen's edge.
export function panLimit(box: Box, scale: number) {
  "worklet";
  return { x: (box.width * (scale - 1)) / 2, y: (box.height * (scale - 1)) / 2 };
}

export function clampPan(value: number, limit: number) {
  "worklet";
  return Math.min(limit, Math.max(-limit, value));
}

// Zooming keeps the point under the fingers (the focal point, measured from
// the screen's centre) where it is.
export function zoomAround(focal: number, startOffset: number, startScale: number, scale: number) {
  "worklet";
  return focal - (focal - startOffset) * (scale / startScale);
}

// The offset that zooms a double tap at `tap` (from the screen's top left)
// into the middle of the screen, held inside the edges.
export function doubleTapOffset(tap: number, side: number, scale: number) {
  "worklet";
  return clampPan(-(tap - side / 2) * (scale - 1), (side * (scale - 1)) / 2);
}

export type DragMode = "page" | "dismiss" | "zoom" | "none";

// The first clear move decides what a one-finger drag does: a zoomed photo
// moves, a sideways drag turns the page, a drag down closes.
export function dragModeFor(scale: number, dx: number, dy: number): DragMode {
  "worklet";
  if (scale > 1.01) return "zoom";
  if (Math.abs(dx) > Math.abs(dy)) return "page";
  return dy > 0 ? "dismiss" : "none";
}

export function pageDrag(dx: number, index: number, count: number) {
  "worklet";
  const pastEdge = (index === 0 && dx > 0) || (index === count - 1 && dx < 0);
  return pastEdge ? dx * EDGE_RESISTANCE : dx;
}

export function pageAfterSwipe(index: number, count: number, dx: number, vx: number, width: number) {
  "worklet";
  const far = Math.abs(dx) > width * PAGE_SWIPE_SHARE || Math.abs(vx) > PAGE_FLING_SPEED;
  if (!far) return index;
  const step = (Math.abs(vx) > PAGE_FLING_SPEED ? vx : dx) < 0 ? 1 : -1;
  return Math.min(count - 1, Math.max(0, index + step));
}

export function closesOnRelease(dy: number, vy: number) {
  "worklet";
  return dy > DISMISS_DISTANCE || vy > DISMISS_SPEED;
}

// The photos kept loaded: the one in view and its neighbours, so a swipe
// shows the next one at once while the rest cost no memory.
export const isLoadedPage = (page: number, index: number) => Math.abs(page - index) <= 1;
