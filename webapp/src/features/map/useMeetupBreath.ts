import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MaplibreMap } from "maplibre-gl";

import type { SpotWithMetrics } from "@shared/app/types";
import { pinShift, type PinSpread } from "@shared/features/map/pinSpread";
import { SPOT_PIN } from "@shared/features/map/spotPin";

import type { GroupTransit } from "./groupTransitions";
import { prefersReducedMotion } from "./motionTokens";
import { breathingPins, breathRing } from "./pinBreath";
import { usePinClock } from "@shared/features/map/usePinClock";

type BreathOptions = {
  enabled: boolean;
  // Posts with a pin of their own at the map's current level.
  pins: SpotWithMetrics[];
  pinScale: number;
  spread: PinSpread;
  transit: GroupTransit;
  // The open pin's hook hides the ring of a pin it draws itself: that pin
  // carries its own (pinBreath.ts).
  onPlaced: () => void;
};

// The ring of a meetup that is running: an element over the map's own pin,
// animated by the styles alone, so the map is not drawn again for it.
export function useMeetupBreath(map: MaplibreMap | null, options: BreathOptions) {
  const latest = useRef(options);
  latest.current = options;
  const { enabled, pins, pinScale, spread } = options;
  // A meetup starts or stops running with no new data.
  const clock = usePinClock(pins);

  useEffect(() => {
    if (!map || !enabled || prefersReducedMotion()) return;
    const now = Date.now();
    const rings = breathingPins(pins, now).map((spot) => {
      const element = breathRing(pinScale, now);
      element.dataset.spotId = spot.id;
      const [shiftX, shiftY] = pinShift(spread, spot.id, pinScale);
      const marker = new maplibregl.Marker({ element, anchor: "center", offset: [shiftX, shiftY - SPOT_PIN.MIDDLE * pinScale] })
        .setLngLat([spot.longitude, spot.latitude])
        .addTo(map);
      return { id: spot.id, element, marker };
    });
    if (!rings.length) return;
    // A pin that is a moving copy has no ring until it is back in place.
    const mark = () => {
      for (const ring of rings) ring.element.classList.toggle("is-moving", latest.current.transit.has(ring.id));
    };
    mark();
    const stop = latest.current.transit.subscribe(mark);
    latest.current.onPlaced();
    return () => {
      stop();
      for (const ring of rings) ring.marker.remove();
    };
  }, [clock, enabled, map, pins, pinScale, spread]);
}
