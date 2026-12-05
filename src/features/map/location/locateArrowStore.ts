import { useSyncExternalStore } from "react";

// Where the locate button's arrow points while the person's dot is out of
// sight. The map writes it on every frame; the button renders again only when
// the arrow shows or goes, and takes the angle by listener, never by a render.
const ANGLE_STEP_DEGREES = 1;

let away = false;
let angle = 0;
const awayListeners = new Set<() => void>();
const angleListeners = new Set<(angle: number) => void>();

const turnBetween = (a: number, b: number) => {
  const diff = Math.abs(a - b) % 360;
  return Math.min(diff, 360 - diff);
};

export const locateArrow = {
  isAway: () => away,
  getAngle: () => angle,
  // null: the dot shows, or there is no position.
  set: (next: number | null) => {
    if (next !== null && (!away || turnBetween(next, angle) >= ANGLE_STEP_DEGREES)) {
      angle = next;
      for (const listener of angleListeners) listener(angle);
    }
    if (away === (next !== null)) return;
    away = next !== null;
    for (const listener of awayListeners) listener();
  },
  subscribeAway: (listener: () => void) => {
    awayListeners.add(listener);
    return () => {
      awayListeners.delete(listener);
    };
  },
  subscribeAngle: (listener: (angle: number) => void) => {
    angleListeners.add(listener);
    return () => {
      angleListeners.delete(listener);
    };
  },
};

export const useLocateAway = () => useSyncExternalStore(locateArrow.subscribeAway, locateArrow.isAway);
