import { createContext, useCallback, useContext, useState, useSyncExternalStore } from "react";

export type SpotHoverSource = "feed" | "map";
export type SpotHover = {
  id: string;
  source: SpotHoverSource;
  coordinate: [number, number];
} | null;

// The spot under the mouse, shared by post rows and the map. A store instead
// of state so a hover only re-renders the rows it touches.
export type SpotHoverStore = {
  get: () => SpotHover;
  set: (next: SpotHover) => void;
  release: (id: string, source: SpotHoverSource) => void;
  subscribe: (listener: () => void) => () => void;
};

const createSpotHoverStore = (): SpotHoverStore => {
  let current: SpotHover = null;
  const listeners = new Set<() => void>();
  const set = (next: SpotHover) => {
    if (current?.id === next?.id && current?.source === next?.source) return;
    current = next;
    for (const listener of listeners) listener();
  };
  return {
    get: () => current,
    set,
    release: (id, source) => {
      if (current?.id === id && current.source === source) set(null);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

export function useCreateSpotHoverStore() {
  const [store] = useState(createSpotHoverStore);
  return store;
}

export const SpotHoverContext = createContext<SpotHoverStore | null>(null);

export const useSpotHoverStore = () => useContext(SpotHoverContext);

const noSubscribe = () => () => undefined;

// Where this spot is hovered from, or null. Re-renders only when that changes.
export function useSpotHoverSource(id: string): SpotHoverSource | null {
  const store = useSpotHoverStore();
  const read = useCallback(() => {
    const hover = store?.get();
    return hover?.id === id ? hover.source : null;
  }, [id, store]);
  return useSyncExternalStore(store?.subscribe ?? noSubscribe, read);
}
