import { useCallback, useRef } from "react";

export type SheetDragInput = {
  height: number;
  min: number;
  max: number;
  onHeight: (height: number) => void;
  onDragging: (dragging: boolean) => void;
  onSettle: (height: number, velocityY: number) => void;
  // Off for a strip that holds buttons of its own: a captured pointer would
  // send their clicks to the strip. A finger stays on its target anyway.
  capture?: boolean;
};

// Pointer version of the feed pan gesture in useMapScreenController1, shared
// by every phone bottom sheet with stops.
export function useSheetDrag({ height, min, max, onHeight, onDragging, onSettle, capture = true }: SheetDragInput) {
  const state = useRef<{
    startY: number;
    startHeight: number;
    lastY: number;
    lastTime: number;
    velocity: number;
    moved: boolean;
  } | null>(null);

  const onPointerDown = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      if (capture) event.currentTarget.setPointerCapture(event.pointerId);
      state.current = {
        startY: event.clientY,
        startHeight: height,
        lastY: event.clientY,
        lastTime: event.timeStamp,
        velocity: 0,
        moved: false,
      };
    },
    [capture, height],
  );

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const drag = state.current;
      if (!drag) return;
      const translation = event.clientY - drag.startY;
      if (!drag.moved && Math.abs(translation) < 8) return;
      if (!drag.moved) {
        drag.moved = true;
        onDragging(true);
      }
      const elapsed = Math.max(1, event.timeStamp - drag.lastTime);
      drag.velocity = ((event.clientY - drag.lastY) / elapsed) * 1000;
      drag.lastY = event.clientY;
      drag.lastTime = event.timeStamp;
      onHeight(Math.min(max, Math.max(min, drag.startHeight - translation)));
    },
    [max, min, onDragging, onHeight],
  );

  const onPointerUp = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const drag = state.current;
      state.current = null;
      if (!drag?.moved) return;
      onDragging(false);
      const translation = event.clientY - drag.startY;
      onSettle(Math.min(max, Math.max(min, drag.startHeight - translation)), drag.velocity);
    },
    [max, min, onDragging, onSettle],
  );

  // The system took the gesture: the sheet goes back to where it started.
  const onPointerCancel = useCallback(() => {
    const drag = state.current;
    state.current = null;
    if (!drag?.moved) return;
    onDragging(false);
    onSettle(drag.startHeight, 0);
  }, [onDragging, onSettle]);

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
}
