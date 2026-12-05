const VIDEO_ROW_MARGIN = 2;

export type FeedVideoGate = {
  isOpen: (spotId: string) => boolean;
  isPaused: () => boolean;
  setOpenIds: (spotIds: ReadonlySet<string>) => void;
  // Something covers the list: only its videos hear it, so no row renders again.
  setPaused: (paused: boolean) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createFeedVideoGate(initialIds: ReadonlySet<string>): FeedVideoGate {
  let openIds = initialIds;
  let paused = false;
  const listeners = new Set<() => void>();
  return {
    isOpen: (spotId) => openIds.has(spotId),
    isPaused: () => paused,
    setOpenIds: (spotIds) => {
      openIds = spotIds;
      listeners.forEach((listener) => listener());
    },
    setPaused: (next) => {
      if (paused === next) return;
      paused = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function spotIdsAroundViewport(
  spots: readonly { id: string }[],
  viewableIndexes: readonly number[],
  margin = VIDEO_ROW_MARGIN,
) {
  const ids = new Set<string>();
  if (!viewableIndexes.length) return ids;
  const first = Math.max(0, Math.min(...viewableIndexes) - margin);
  const last = Math.min(spots.length - 1, Math.max(...viewableIndexes) + margin);
  for (let index = first; index <= last; index += 1) ids.add(spots[index].id);
  return ids;
}
