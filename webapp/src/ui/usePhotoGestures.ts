import { useCallback, useEffect, useRef, type MouseEvent, type PointerEvent } from "react";

const SWIPE_PX = 40;
const MOVE_PX = 10;
const MAX_SCALE = 4;
const TAP_SCALE = 2.5;
const DOUBLE_TAP_MS = 280;
const DOUBLE_TAP_PX = 30;

type Point = { x: number; y: number };
type Zoom = { scale: number; x: number; y: number };
const NO_ZOOM: Zoom = { scale: 1, x: 0, y: 0 };

// One press lasts from the first finger down to the last finger up. A press
// that ever had two fingers is a pinch, never a swipe or a tap.
type Press = {
  id: number;
  start: Point;
  multi: boolean;
  moved: boolean;
  pinch: { distance: number; middle: Point; zoom: Zoom } | null;
  pan: { from: Point; zoom: Zoom } | null;
};

type Input = {
  onStep: (delta: number) => void;
  onTap: () => void;
  swipeable: boolean;
  resetKey: unknown;
};

const middleOf = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distanceOf = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// Pinch to zoom, drag to pan while zoomed, double tap to toggle zoom, and a
// sideways swipe between photos only at the normal size. The transform goes
// straight onto the image, so a gesture never re-renders the viewer.
export function usePhotoGestures({ onStep, onTap, swipeable, resetKey }: Input) {
  const image = useRef<HTMLImageElement | null>(null);
  const zoom = useRef<Zoom>(NO_ZOOM);
  const pointers = useRef(new Map<number, Point>());
  const press = useRef<Press | null>(null);
  const ignoreClickUntil = useRef(-Infinity);
  const touch = useRef(false);
  const lastTap = useRef<{ at: number; point: Point; timer: number } | null>(null);
  const latest = useRef({ onStep, onTap });
  latest.current = { onStep, onTap };

  const imageRef = useCallback((node: HTMLImageElement | null) => {
    image.current = node;
    zoom.current = NO_ZOOM;
  }, []);

  useEffect(
    () => () => {
      if (lastTap.current) window.clearTimeout(lastTap.current.timer);
      lastTap.current = null;
      pointers.current.clear();
      press.current = null;
    },
    [resetKey],
  );

  const apply = (next: Zoom, settle = false) => {
    zoom.current = next;
    const node = image.current;
    if (!node) return;
    node.classList.toggle("settle", settle);
    node.style.transform =
      next.scale === 1 ? "" : `translate(${next.x}px, ${next.y}px) scale(${next.scale})`;
  };

  // The untransformed centre of the image and how far the zoomed picture may
  // move before an edge comes into view.
  const box = () => {
    const node = image.current;
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    const width = node.offsetWidth;
    const height = node.offsetHeight;
    const ratio = node.naturalWidth && node.naturalHeight ? node.naturalWidth / node.naturalHeight : width / height;
    return {
      center: { x: rect.left + rect.width / 2 - zoom.current.x, y: rect.top + rect.height / 2 - zoom.current.y },
      width,
      height,
      shownWidth: Math.min(width, height * ratio),
      shownHeight: Math.min(height, width / ratio),
    };
  };
  const clamp = (next: Zoom, frame: NonNullable<ReturnType<typeof box>>): Zoom => {
    const scale = Math.min(MAX_SCALE, Math.max(1, next.scale));
    const limitX = Math.max(0, (frame.shownWidth * scale - frame.width) / 2);
    const limitY = Math.max(0, (frame.shownHeight * scale - frame.height) / 2);
    return {
      scale,
      x: Math.min(limitX, Math.max(-limitX, next.x)),
      y: Math.min(limitY, Math.max(-limitY, next.y)),
    };
  };

  // Each change in the number of fingers starts the movement again from where
  // the picture is now, so lifting one finger of a pinch does not jump.
  const rebase = (current: Press) => {
    const points = [...pointers.current.values()];
    const [first, second] = points;
    current.pinch = second
      ? { distance: distanceOf(first, second), middle: middleOf(first, second), zoom: zoom.current }
      : null;
    current.pan = !second && first ? { from: first, zoom: zoom.current } : null;
  };

  const toggleZoom = (point: Point) => {
    const frame = box();
    if (!frame) return;
    if (zoom.current.scale > 1) return apply(NO_ZOOM, true);
    const x = (1 - TAP_SCALE) * (point.x - frame.center.x);
    const y = (1 - TAP_SCALE) * (point.y - frame.center.y);
    apply(clamp({ scale: TAP_SCALE, x, y }, frame), true);
  };

  const onPointerDown = (event: PointerEvent) => {
    const point = { x: event.clientX, y: event.clientY };
    // A primary pointer starts a new press: a lost pointerup must not leave
    // a finger behind.
    if (event.isPrimary) {
      pointers.current.clear();
      press.current = null;
    }
    touch.current = event.pointerType !== "mouse";
    pointers.current.set(event.pointerId, point);
    const current =
      press.current ?? { id: event.pointerId, start: point, multi: false, moved: false, pinch: null, pan: null };
    if (press.current) current.multi = true;
    press.current = current;
    rebase(current);
  };

  const onPointerMove = (event: PointerEvent) => {
    const current = press.current;
    if (!current || !pointers.current.has(event.pointerId)) return;
    const point = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, point);
    if (distanceOf(point, current.start) > MOVE_PX) current.moved = true;
    const frame = box();
    if (!frame) return;
    const [first, second] = [...pointers.current.values()];
    if (current.pinch && second) {
      const { distance, middle, zoom: from } = current.pinch;
      const scale = (from.scale * distanceOf(first, second)) / distance;
      const now = middleOf(first, second);
      // The spot of the picture that was between the fingers stays there.
      const factor = scale / from.scale;
      apply(
        clamp(
          {
            scale,
            x: now.x - frame.center.x - factor * (middle.x - frame.center.x - from.x),
            y: now.y - frame.center.y - factor * (middle.y - frame.center.y - from.y),
          },
          frame,
        ),
      );
    } else if (current.pan && zoom.current.scale > 1) {
      const { from, zoom: start } = current.pan;
      apply(clamp({ ...start, x: start.x + point.x - from.x, y: start.y + point.y - from.y }, frame));
    }
  };

  const end = (event: PointerEvent, cancelled: boolean) => {
    const current = press.current;
    if (!pointers.current.delete(event.pointerId) || !current) return;
    if (pointers.current.size) return rebase(current);
    press.current = null;
    if (zoom.current.scale > 1 && zoom.current.scale < 1.05) apply(NO_ZOOM, true);
    if (current.multi || current.moved) ignoreClickUntil.current = event.timeStamp + 500;
    if (cancelled || current.multi || zoom.current.scale > 1 || !swipeable) return;
    const dx = event.clientX - current.start.x;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(event.clientY - current.start.y)) return;
    latest.current.onStep(dx < 0 ? 1 : -1);
  };

  // A mouse click closes at once; a finger waits a moment for a second tap.
  const onClick = (event: MouseEvent) => {
    if (event.timeStamp < ignoreClickUntil.current) return;
    if (!touch.current) return latest.current.onTap();
    const point = { x: event.clientX, y: event.clientY };
    const last = lastTap.current;
    if (last && event.timeStamp - last.at < DOUBLE_TAP_MS && distanceOf(point, last.point) < DOUBLE_TAP_PX) {
      window.clearTimeout(last.timer);
      lastTap.current = null;
      return toggleZoom(point);
    }
    if (last) window.clearTimeout(last.timer);
    const timer = window.setTimeout(() => {
      lastTap.current = null;
      latest.current.onTap();
    }, DOUBLE_TAP_MS);
    lastTap.current = { at: event.timeStamp, point, timer };
  };

  return {
    imageRef,
    handlers: {
      onClick,
      onPointerDown,
      onPointerMove,
      onPointerUp: (event: PointerEvent) => end(event, false),
      onPointerCancel: (event: PointerEvent) => end(event, true),
    },
  };
}
