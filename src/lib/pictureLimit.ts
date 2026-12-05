// A backend that takes several pictures says how many in its runtime config;
// an older one says nothing and takes one file, so that is the answer then.
const MAX_SUPPORTED = 6;

const parseLimit = (value: unknown) => {
  const limit = (value as { maxSpotPictures?: unknown } | null)?.maxSpotPictures;
  return Number.isInteger(limit) && (limit as number) > 1
    ? Math.min(limit as number, MAX_SUPPORTED)
    : 1;
};

export const spotPictureLimitLoader = (apiUrl: string) => {
  let pending: Promise<number> | null = null;
  return () =>
    (pending ??= fetch(`${apiUrl}/api/runtime-config`, { headers: { Accept: "application/json" } })
      .then(async (response) => (response.ok ? parseLimit(await response.json()) : 1))
      .catch(() => {
        // A failed check is asked again next time instead of staying at one.
        pending = null;
        return 1;
      }));
};
