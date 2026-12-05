import type { CardSwipe } from "@shared/features/map/feed/cardSwipe";

export { swipeBetween, type CardSwipe, type RowStop } from "@shared/features/map/feed/cardSwipe";

export function createCardSwipe() {
  let current: CardSwipe | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set: (next: CardSwipe | null) => {
      if (!next && !current) return;
      current = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const cardSwipe = createCardSwipe();
