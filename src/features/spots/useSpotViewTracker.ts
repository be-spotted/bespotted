import { useCallback, useEffect, useMemo } from "react";

import type { BespottedApi } from "../../lib/api/client";
import { createSpotViewTracker, type TrackableSpot } from "./spotViewTracker";

type Input = {
  api: BespottedApi;
  currentUserId: string | null | undefined;
  demo: boolean;
  readOnlyGuest: boolean;
};

/** Batches post list impressions and detail opens for signed-in users and guests. */
export function useSpotViewTracker({ api, currentUserId, demo, readOnlyGuest }: Input) {
  const tracker = useMemo(
    () =>
      createSpotViewTracker({
        enabled: !demo,
        send: (batch) => api.spots.recordViews(batch, { guest: readOnlyGuest }),
      }),
    [api, currentUserId, demo, readOnlyGuest],
  );

  useEffect(() => {
    tracker.setEnabled(!demo);
    return () => tracker.dispose();
  }, [demo, tracker]);

  const recordSpotImpression = useCallback(
    (spot: TrackableSpot) => tracker.recordImpression(spot),
    [tracker],
  );
  const recordSpotOpen = useCallback(
    (spot: TrackableSpot) => tracker.recordOpen(spot),
    [tracker],
  );
  const flushSpotViews = useCallback(() => tracker.flush(), [tracker]);

  return { flushSpotViews, recordSpotImpression, recordSpotOpen };
}
