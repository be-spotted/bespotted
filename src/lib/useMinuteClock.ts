import { useSyncExternalStore } from "react";

const MINUTE_MS = 60_000;

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

const currentMinute = () => Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS;

// One timer for every label on screen, set for the next whole minute, so
// "today" and "tomorrow" turn over at midnight without a reload. A sleeping
// device fires it late; the minute is read again then, never counted.
const schedule = () => {
  timer = setTimeout(() => {
    for (const listener of listeners) listener();
    schedule();
  }, currentMinute() + MINUTE_MS - Date.now() + 50);
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  if (timer === null) schedule();
  return () => {
    listeners.delete(listener);
    if (listeners.size || timer === null) return;
    clearTimeout(timer);
    timer = null;
  };
};

/** The current time, floored to the minute; its users render again when the minute changes. */
export function useMinuteClock(): number {
  return useSyncExternalStore(subscribe, currentMinute, currentMinute);
}
