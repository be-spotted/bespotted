import { useEffect } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MaplibreMap } from "maplibre-gl";

import type { SpotWithMetrics } from "@shared/app/types";
import { SPOT_PIN } from "@shared/features/map/spotPin";

import { onPinPictureReady } from "./pinPictureStore";
import { drawSpotPin, PIN_ANCHOR_OFFSET, pinLookOf } from "./spotPinImages";

const GHOST_OPACITY = 0.45;

type GhostOptions = {
  spot: SpotWithMetrics | null;
  spots: SpotWithMetrics[];
  pinScale: number;
};

// A post being edited or read that has no pin of its own on the map, like one
// that has ended, still marks its place with a faded pin you cannot click.
export function useGhostSpotPin(map: MaplibreMap | null, { spot, spots, pinScale }: GhostOptions) {
  const ghost = spot && !spots.some((item) => item.id === spot.id) ? spot : null;

  useEffect(() => {
    if (!map || !ghost) return;
    const element = document.createElement("div");
    element.className = "spot-ghost-pin";
    element.style.pointerEvents = "none";
    element.setAttribute("aria-hidden", "true");
    const look = pinLookOf(ghost, Date.now());
    const paint = () => {
      const canvas = drawSpotPin(look);
      canvas.style.display = "block";
      canvas.style.width = `${SPOT_PIN.WIDTH * pinScale}px`;
      canvas.style.height = `${SPOT_PIN.HEIGHT * pinScale}px`;
      element.replaceChildren(canvas);
    };
    paint();
    const stop = onPinPictureReady((picture) => {
      if (picture === look.picture) paint();
    });
    const marker = new maplibregl.Marker({
      element,
      anchor: "bottom",
      offset: [0, PIN_ANCHOR_OFFSET * pinScale],
      opacity: String(GHOST_OPACITY),
    })
      .setLngLat([ghost.longitude, ghost.latitude])
      .addTo(map);
    return () => {
      stop();
      marker.remove();
    };
  }, [map, ghost, pinScale]);
}
