import { useCallback, useEffect, useRef, useState } from "react";

import type { HubSummary } from "../../../app/types";
import type { BespottedApi } from "../../../lib/api/client";
import { DISCOVERY_RADIUS_KM } from "../../../lib/configConstants";

export type RemoteHubsInput = {
  api: BespottedApi;
  demo: boolean;
  feedPosition: [number, number] | null;
  locationReady: boolean;
  readOnlyGuest: boolean;
};

export function useRemoteHubs({ api, demo, feedPosition, locationReady, readOnlyGuest }: RemoteHubsInput) {
  const [remoteHubs, setRemoteHubs] = useState<HubSummary[]>([]);
  const [hubsLoading, setHubsLoading] = useState(false);
  const remoteHubsRef = useRef<HubSummary[]>([]);

  useEffect(() => {
    remoteHubsRef.current = remoteHubs;
  }, [remoteHubs]);

  const loadHubs = useCallback(async () => {
    if (demo) {
      if (remoteHubsRef.current.length) setRemoteHubs([]);
      return;
    }

    if (!remoteHubsRef.current.length) setHubsLoading(true);
    try {
      const hubs = await api.spots.hubs(
        {
          ...(feedPosition
            ? {
                lat: feedPosition[1],
                lng: feedPosition[0],
                radiusKm: DISCOVERY_RADIUS_KM,
              }
            : {}),
          limit: 14,
        },
        { guest: readOnlyGuest },
      );
      setRemoteHubs(hubs);
      remoteHubsRef.current = hubs;
    } catch {
      if (!remoteHubsRef.current.length) setRemoteHubs([]);
    } finally {
      setHubsLoading(false);
    }
  }, [api, demo, readOnlyGuest, feedPosition]);

  useEffect(() => {
    if (locationReady) void loadHubs();
  }, [loadHubs, locationReady]);

  return { hubsLoading, loadHubs, remoteHubs };
}
