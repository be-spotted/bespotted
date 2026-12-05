import { useSyncExternalStore } from "react";

// One value kept outside React. Only the components that read it with
// useStoreValue render when it changes, so a value that moves on a tap or a
// swipe does not render the screen that holds it.
export type ValueStore<T> = { get: () => T; set: (next: T) => void; subscribe: (listener: () => void) => () => void };

export function valueStore<T>(initial: T): ValueStore<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next) => {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export const useStoreValue = <T,>(store: ValueStore<T>) => useSyncExternalStore(store.subscribe, store.get);
