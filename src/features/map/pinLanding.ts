import { pinLandMotion } from "../../ui/tokens/pinLandMotion";

// The post just published. Its pin stays off the map until it lands
// (useOpenSpotMarker plays it, see playPinLanding.ts), or until the wait is over.
type Landing = { id: string; playing: boolean; timer: ReturnType<typeof setTimeout> };

export function createPinLanding() {
  let current: Landing | null = null;
  const listeners = new Set<() => void>();

  const end = (id: string) => {
    if (current?.id !== id) return;
    clearTimeout(current.timer);
    current = null;
    for (const listener of listeners) listener();
  };

  return {
    mark: (id: string) => {
      if (current) clearTimeout(current.timer);
      current = { id, playing: false, timer: setTimeout(() => end(id), pinLandMotion.waitMs) };
      for (const listener of listeners) listener();
    },
    // The post whose pin the map must not draw for now.
    held: () => current?.id ?? null,
    waiting: (id: string) => current?.id === id && !current.playing,
    // The landing starts: from here its player ends it, not the wait.
    take: (id: string) => {
      if (current?.id !== id || current.playing) return false;
      clearTimeout(current.timer);
      current.playing = true;
      return true;
    },
    end,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type PinLanding = ReturnType<typeof createPinLanding>;

export const pinLanding = createPinLanding();
