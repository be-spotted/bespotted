import {
  useEffect,
  useRef,
  type Dispatch,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type SetStateAction,
} from "react";

import { panView, zoomViewAt, type CropPoint, type CropSize, type CropView } from "@shared/features/profile/cropMath";

type CropGestureInput = {
  frameRef: RefObject<HTMLDivElement | null>;
  image: CropSize | null;
  frame: CropSize | null;
  setView: Dispatch<SetStateAction<CropView>>;
};

const WHEEL_ZOOM_SPEED = 0.002;
const KEY_PAN_STEP = 16;
const KEY_ZOOM_STEP = 1.1;

const midpoint = (a: CropPoint, b: CropPoint) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: CropPoint, b: CropPoint) => Math.hypot(a.x - b.x, a.y - b.y);

const fromCentre = (node: HTMLElement | null, point: CropPoint): CropPoint => {
  const box = node?.getBoundingClientRect();
  if (!box) return { x: 0, y: 0 };
  return { x: point.x - box.left - box.width / 2, y: point.y - box.top - box.height / 2 };
};

// Drag pans, two pointers pinch, the wheel zooms at the cursor and arrow keys
// pan for keyboard users. All of it stays inside the crop frame.
export function useCropGestures({ frameRef, image, frame, setView }: CropGestureInput) {
  const pointers = useRef(new Map<number, CropPoint>());
  const sizes = useRef({ image, frame });
  sizes.current = { image, frame };

  useEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    // React registers wheel listeners as passive, so preventDefault needs a native one.
    const onWheel = (event: WheelEvent) => {
      const { image: picture, frame: box } = sizes.current;
      if (!picture || !box) return;
      event.preventDefault();
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      const anchor = fromCentre(node, { x: event.clientX, y: event.clientY });
      setView((view) =>
        zoomViewAt(view, view.zoom * Math.exp(-delta * WHEEL_ZOOM_SPEED), anchor, picture, box),
      );
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [frameRef, setView]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const active = pointers.current;
    const previous = active.get(event.pointerId);
    const { image: picture, frame: box } = sizes.current;
    if (!previous || !picture || !box) return;
    const next = { x: event.clientX, y: event.clientY };
    const other = [...active.entries()].find(([id]) => id !== event.pointerId)?.[1];
    active.set(event.pointerId, next);
    if (!other) {
      const delta = { x: next.x - previous.x, y: next.y - previous.y };
      setView((view) => panView(view, delta, picture, box));
      return;
    }
    const before = distance(previous, other);
    if (!before) return;
    const ratio = distance(next, other) / before;
    const midBefore = midpoint(previous, other);
    const midAfter = midpoint(next, other);
    const anchor = fromCentre(frameRef.current, midAfter);
    const delta = { x: midAfter.x - midBefore.x, y: midAfter.y - midBefore.y };
    setView((view) =>
      zoomViewAt(panView(view, delta, picture, box), view.zoom * ratio, anchor, picture, box),
    );
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const { image: picture, frame: box } = sizes.current;
    if (!picture || !box) return;
    const step = event.shiftKey ? KEY_PAN_STEP * 3 : KEY_PAN_STEP;
    const pans: Record<string, CropPoint> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const pan = pans[event.key];
    const zoomKeys: Record<string, number> = { "+": KEY_ZOOM_STEP, "=": KEY_ZOOM_STEP, "-": 1 / KEY_ZOOM_STEP };
    const zoom = zoomKeys[event.key];
    if (!pan && !zoom) return;
    event.preventDefault();
    setView((view) =>
      pan
        ? panView(view, pan, picture, box)
        : zoomViewAt(view, view.zoom * zoom, { x: 0, y: 0 }, picture, box),
    );
  };

  return {
    onKeyDown,
    onPointerCancel: onPointerEnd,
    onPointerDown,
    onPointerMove,
    onPointerUp: onPointerEnd,
  };
}
