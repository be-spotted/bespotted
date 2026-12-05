import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";

const LONG_PRESS_MS = 450;
const DOUBLE_TAP_MS = 350;
const MOVE_SLOP = 10;
const TAP_SLOP = 40;

type Press = { x: number; y: number; timer: number; fired: boolean };
type Tap = { at: number; x: number; y: number };

// Touch gestures on a chat bubble: a long press opens the menu, a double tap
// gives the heart. A mouse keeps its own clicks, so text can still be selected
// with a double click on a computer.
export function useBubbleGestures({
  enabled,
  onLongPress,
  onDoubleTap,
}: {
  enabled: boolean;
  onLongPress: () => void;
  onDoubleTap: () => void;
}) {
  const press = useRef<Press | null>(null);
  const lastTap = useRef<Tap | null>(null);
  const firedAt = useRef(0);
  const stop = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(() => stop, []);

  const fire = () => {
    const current = press.current;
    if (!current || current.fired) return;
    window.clearTimeout(current.timer);
    current.fired = true;
    firedAt.current = Date.now();
    lastTap.current = null;
    onLongPress();
  };

  if (!enabled) return {};
  return {
    onPointerDown: (event: PointerEvent) => {
      if (event.pointerType === "mouse" || !event.isPrimary) return;
      stop();
      press.current = {
        x: event.clientX,
        y: event.clientY,
        timer: window.setTimeout(fire, LONG_PRESS_MS),
        fired: false,
      };
    },
    onPointerMove: (event: PointerEvent) => {
      const current = press.current;
      if (current && !current.fired && Math.hypot(event.clientX - current.x, event.clientY - current.y) > MOVE_SLOP) {
        stop();
      }
    },
    onPointerUp: (event: PointerEvent) => {
      const current = press.current;
      stop();
      if (!current || current.fired) return;
      if ((event.target as Element).closest("a")) return;
      const last = lastTap.current;
      const near = last && Math.hypot(event.clientX - last.x, event.clientY - last.y) < TAP_SLOP;
      if (last && near && event.timeStamp - last.at < DOUBLE_TAP_MS) {
        lastTap.current = null;
        onDoubleTap();
      } else {
        lastTap.current = { at: event.timeStamp, x: event.clientX, y: event.clientY };
      }
    },
    onPointerCancel: stop,
    // Android opens its own menu on a long press; ours replaces it.
    onContextMenu: (event: MouseEvent) => {
      if (press.current) {
        event.preventDefault();
        fire();
      } else if (Date.now() - firedAt.current < 1500) {
        event.preventDefault();
      }
    },
  };
}
