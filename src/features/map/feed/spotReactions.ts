export const toggledCount = (
  count: number | undefined,
  active: boolean | undefined,
) => Math.max(0, (count ?? 0) + (active ? -1 : 1));

export const patchById = <T extends { id: string }>(
  items: T[],
  id: string,
  patch: NoInfer<Partial<T>>,
) => items.map((item) => (item.id === id ? { ...item, ...patch } : item));

export function withSavedState<
  T extends { id: string; saved?: boolean; savesCount?: number },
>(
  savedList: T[],
  id: string,
  saved: boolean,
  savesCount: number,
  current: () => T,
) {
  if (!saved) return savedList.filter((item) => item.id !== id);
  const updated = { ...current(), saved, savesCount };
  return savedList.some((item) => item.id === id)
    ? savedList.map((item) => (item.id === id ? updated : item))
    : [updated, ...savedList];
}

export function demoSavedIds(
  spots: { id: string; saved?: boolean }[],
  id: string,
  saved: boolean,
) {
  const ids = new Set(
    spots.filter((item) => item.saved).map((item) => item.id),
  );
  if (saved) ids.add(id);
  else ids.delete(id);
  return ids;
}

export function createInFlightGuard() {
  const active = new Set<string>();
  return async (key: string, task: () => Promise<void>) => {
    if (active.has(key)) return false;
    active.add(key);
    try {
      await task();
    } finally {
      active.delete(key);
    }
    return true;
  };
}
