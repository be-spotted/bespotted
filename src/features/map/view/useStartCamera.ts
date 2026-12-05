import { useEffect, useRef, useState } from "react";
import { useSafeAreaFrame } from "react-native-safe-area-context";

import { mapView } from "./mapViewStore";
import { rememberRest, startDecision, storeLastCamera, storeLastFix, type StartDecision, type StartInput } from "./startCameraStore";

const STORE_DELAY_MS = 1000;

// Where the map and the feed start (startCameraStore.ts); null until decided,
// which for a returning person is one storage read.
export function useStartDecision({ api, demo, readOnlyGuest }: Omit<StartInput, "size">) {
  const [start, setStart] = useState<StartDecision | null>(null);
  const { width, height } = useSafeAreaFrame();
  const input = useRef({ api, demo, readOnlyGuest, size: { width, height } });
  useEffect(() => {
    let live = true;
    void startDecision(input.current).then((decided) => {
      if (live) setStart(decided);
    });
    return () => {
      live = false;
    };
  }, []);
  return start;
}

// Keeps the camera for the next run, a second after the map rests, and the
// rounded place of the last fix, so a next run far from the stored camera
// opens there instead.
export function useKeepStartCamera(userPosition: [number, number] | null) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = mapView.subscribeRest(() => {
      clearTimeout(timer);
      const settled = mapView.getRest();
      if (settled) rememberRest({ center: settled.center, zoom: settled.zoom });
      timer = setTimeout(() => {
        const rest = mapView.getRest();
        if (rest && !mapView.isMoving()) storeLastCamera({ center: rest.center, zoom: rest.zoom });
      }, STORE_DELAY_MS);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, []);
  useEffect(() => {
    if (userPosition) storeLastFix(userPosition);
  }, [userPosition]);
}
