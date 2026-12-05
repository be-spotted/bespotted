export const MAX_PENDING_SPOT_DELETES = 100;
const PENDING_DELETE_RETRY_CONCURRENCY = 4;

export const pendingSpotDeletesStoreKey = (baseStoreKey: string, scope: string) =>
  `${baseStoreKey}:${encodeURIComponent(scope)}`;

export const parsePendingSpotDeleteIds = (value: string | null) => {
  if (!value) return new Set<string>();
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return new Set<string>();
    return new Set(
      parsed
        .filter(
          (id): id is string =>
            typeof id === "string" && id.trim().length > 0,
        )
        .map((id) => id.trim())
        .slice(-MAX_PENDING_SPOT_DELETES),
    );
  } catch {
    return new Set<string>();
  }
};

const isAlreadyDeleted = (error: unknown) =>
  !!error &&
  typeof error === "object" &&
  "status" in error &&
  error.status === 404;

export const retryPendingSpotDeletes = async (
  ids: Set<string>,
  deleteSpot: (id: string) => Promise<void>,
) => {
  const remaining = new Set<string>();
  const queued = [...ids];
  for (
    let offset = 0;
    offset < queued.length;
    offset += PENDING_DELETE_RETRY_CONCURRENCY
  ) {
    await Promise.all(
      queued
        .slice(offset, offset + PENDING_DELETE_RETRY_CONCURRENCY)
        .map(async (id) => {
          try {
            await deleteSpot(id);
          } catch (error: unknown) {
            if (!isAlreadyDeleted(error)) remaining.add(id);
          }
        }),
    );
  }
  return remaining;
};
