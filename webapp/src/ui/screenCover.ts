import { useLayoutEffect, useSyncExternalStore } from "react";

// Layers that cover the whole screen (the consent dialog) register here, so
// motion meant to be seen can wait until nothing hides it.
let covers = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useScreenCover(active: boolean) {
  useLayoutEffect(() => {
    if (!active) return;
    covers += 1;
    emit();
    return () => {
      covers -= 1;
      emit();
    };
  }, [active]);
}

export const isScreenUncovered = () => covers === 0;

export function useScreenUncovered() {
  return useSyncExternalStore(subscribe, isScreenUncovered);
}
