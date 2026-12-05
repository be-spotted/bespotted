import type { Map as MaplibreMap } from "maplibre-gl";

// Work for the map that can wait, such as painting a pin image or repainting
// one for its picture (a canvas paint and a texture upload): it waits until
// the map rests and runs in idle time, a few items at once, never inside a
// gesture or a level switch.
const BUDGET_MS = 6;
const IDLE_TIMEOUT_MS = 300;
const FALLBACK_DELAY_MS = 50;

type Deadline = { timeRemaining: () => number };

// Safari has no requestIdleCallback.
const whenIdle = (run: (deadline: Deadline) => void) => {
  if (typeof window.requestIdleCallback === "function") {
    const handle = window.requestIdleCallback(run, { timeout: IDLE_TIMEOUT_MS });
    return () => window.cancelIdleCallback(handle);
  }
  const handle = window.setTimeout(() => {
    const start = performance.now();
    run({ timeRemaining: () => BUDGET_MS - (performance.now() - start) });
  }, FALLBACK_DELAY_MS);
  return () => window.clearTimeout(handle);
};

export function idleQueue(map: MaplibreMap, apply: (key: string) => void) {
  const pending = new Set<string>();
  let cancelIdle: (() => void) | null = null;
  let waitingForRest = false;
  const schedule = () => {
    if (cancelIdle || waitingForRest || !pending.size) return;
    cancelIdle = whenIdle(flush);
  };
  const onRest = () => {
    waitingForRest = false;
    schedule();
  };
  const flush = (deadline: Deadline) => {
    cancelIdle = null;
    if (map.isMoving()) {
      waitingForRest = true;
      map.once("moveend", onRest);
      return;
    }
    const start = performance.now();
    for (const key of pending) {
      pending.delete(key);
      apply(key);
      if (performance.now() - start >= BUDGET_MS || deadline.timeRemaining() < 1) break;
    }
    schedule();
  };
  return {
    add: (key: string) => {
      pending.add(key);
      schedule();
    },
    cancel: () => {
      cancelIdle?.();
      cancelIdle = null;
      map.off("moveend", onRest);
      pending.clear();
    },
  };
}
