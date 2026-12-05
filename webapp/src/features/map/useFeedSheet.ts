import { useCallback, useLayoutEffect, useMemo, useRef } from "react";

import { FEED_LEVELS, settleSheetLevel, type FeedLevel } from "@shared/features/map/feed/sheetStops";
import type { SheetMotion } from "./sheetMotion";
import { releaseVelocity, rubberBand, rubberBandInverse, type DragSample } from "./sheetMotionMath";

const DRAG_SLOP_PX = 8;

export type FeedSheetInput = {
  motion: SheetMotion;
  stops: Record<FeedLevel, number>;
  level: FeedLevel;
  onLevel: (level: FeedLevel) => void;
};

// Places the phone frame on the stop React committed: a stop changed from
// outside (a group opening, Back) slides there from wherever the sheet is.
export function useFeedSheetFrame({ motion, stops, height, wide }: {
  motion: SheetMotion;
  stops: Record<FeedLevel, number>;
  height: number;
  wide: boolean;
}) {
  const heightRef = useRef(height);
  heightRef.current = height;
  useLayoutEffect(() => {
    if (wide) return;
    motion.setStops(stops.peek, stops.full);
    motion.settle(heightRef.current);
  }, [motion, stops.full, stops.peek, wide]);
  useLayoutEffect(() => {
    if (!wide && motion.target() !== height) motion.settle(height);
  }, [height, motion, wide]);
  return wide ? undefined : motion.attachFrame;
}

// The slide starts at once; React commits the new stop only after the slide
// is on the compositor, so the render of the other state cannot hold it up.
export function useFeedStopChange({ motion, stops, level, onLevel }: FeedSheetInput) {
  const latest = useRef({ level, onLevel, stops });
  latest.current = { level, onLevel, stops };
  return useCallback(
    (next: FeedLevel, velocity = 0) => {
      motion.settle(latest.current.stops[next], velocity);
      if (next === latest.current.level) return;
      requestAnimationFrame(() =>
        setTimeout(() => {
          if (motion.target() === latest.current.stops[next]) latest.current.onLevel(next);
        }, 0),
      );
    },
    [motion],
  );
}

// `startAt` is where the finger holds the sheet: its height, or under the
// lowest stop the finger's own distance, which the sheet follows only in part.
type Drag = { startY: number; startAt: number; moved: boolean; samples: DragSample[] };

// No React state changes while the finger is down: the sheet follows by
// transform, and the stop is chosen on release from the height and speed.
export function useFeedSheetDrag(input: FeedSheetInput, capture = true) {
  const { motion } = input;
  const changeStop = useFeedStopChange(input);
  const stops = useRef(input.stops);
  stops.current = input.stops;
  const drag = useRef<Drag | null>(null);

  return useMemo(() => {
    // Between its stops the sheet is under the finger. Past the lowest one it
    // gives less and less (rubberBand); it never goes over its full height.
    const shownAt = (current: Drag, y: number) => {
      const { peek, full } = stops.current;
      const at = current.startAt - (y - current.startY);
      return at < peek ? peek - rubberBand(peek - at) : Math.min(full, at);
    };
    const onPointerDown = (event: React.PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      if (capture) event.currentTarget.setPointerCapture(event.pointerId);
      const shown = motion.grab();
      const { peek } = stops.current;
      drag.current = {
        startY: event.clientY,
        startAt: shown < peek ? peek - rubberBandInverse(peek - shown) : shown,
        moved: false,
        samples: [{ y: event.clientY, t: event.timeStamp }],
      };
    };
    const onPointerMove = (event: React.PointerEvent<HTMLElement>) => {
      const current = drag.current;
      if (!current) return;
      if (!current.moved && Math.abs(event.clientY - current.startY) < DRAG_SLOP_PX) return;
      current.moved = true;
      current.samples.push({ y: event.clientY, t: event.timeStamp });
      if (current.samples.length > 12) current.samples.shift();
      motion.follow(shownAt(current, event.clientY));
    };
    const onPointerUp = (event: React.PointerEvent<HTMLElement>) => {
      const current = drag.current;
      drag.current = null;
      if (!current) return;
      if (!current.moved) {
        motion.settle(motion.target());
        return;
      }
      current.samples.push({ y: event.clientY, t: event.timeStamp });
      const velocityY = releaseVelocity(current.samples);
      const shown = shownAt(current, event.clientY);
      changeStop(settleSheetLevel(shown, velocityY, stops.current, FEED_LEVELS), -velocityY);
    };
    // The system took the gesture (a back swipe, a scroll): its point and the
    // speed so far say nothing about where the person wanted the sheet.
    const onPointerCancel = () => {
      if (!drag.current) return;
      drag.current = null;
      motion.settle(motion.target());
    };
    return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
  }, [capture, changeStop, motion]);
}
