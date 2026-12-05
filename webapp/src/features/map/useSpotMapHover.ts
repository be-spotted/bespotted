import { useEffect, useRef } from "react";
import type { MapGeoJSONFeature, Map as MaplibreMap, MapLayerMouseEvent } from "maplibre-gl";

import { PIN_BACK_OPACITY } from "@shared/features/map/spotPin";

import { shownFeatures } from "./levelFeatures";
import { SPOT_BODY_LAYERS } from "./mapLayers";
import type { SpotHoverStore } from "./spotHover";

// Phones send mouse events after a tap; hover linking is for real mice.
export const canHover = () => window.matchMedia("(hover: hover)").matches;

// Pins set back behind an open one do not take the hover from it.
const takesHover = (feature: MapGeoJSONFeature) => Number(feature.state?.shown ?? 1) > PIN_BACK_OPACITY / 2;

// A note sits over the map, so the mouse moving onto it leaves the pin. The
// note under the mouse still hovers its spot, and hides while it does: ending
// the hover here would bring it back under the mouse.
const onOwnNote = (event: MapLayerMouseEvent, id: string) => {
  // Leaving the canvas for the note is a mouseout, which names the note as
  // its relatedTarget.
  const { relatedTarget, target } = event.originalEvent;
  return [target, relatedTarget].some(
    (node) => node instanceof Element && node.closest<HTMLElement>(".spot-note")?.dataset.spotId === id,
  );
};

// Reports spot pins hovered on the map to the post rows and the open marker.
export function useSpotMapHover(map: MaplibreMap | null, store: SpotHoverStore | null, enabled: boolean) {
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    if (!map || !store) return;
    const onPinMove = (event: MapLayerMouseEvent) => {
      // The other levels' pins are in the same layer, only hidden.
      const feature = shownFeatures(event.features ?? [])[0];
      const id = String(feature?.properties?.spotId ?? "");
      if (!id || !enabledRef.current || !canHover() || feature?.geometry.type !== "Point") return;
      if (!takesHover(feature)) return;
      store.set({ id, source: "map", coordinate: feature.geometry.coordinates as [number, number] });
    };
    const onPinLeave = (event: MapLayerMouseEvent) => {
      const hover = store.get();
      if (hover?.source === "map" && !onOwnNote(event, hover.id)) store.release(hover.id, "map");
    };
    for (const layer of SPOT_BODY_LAYERS) {
      map.on("mousemove", layer, onPinMove);
      map.on("mouseleave", layer, onPinLeave);
    }
    return () => {
      for (const layer of SPOT_BODY_LAYERS) {
        map.off("mousemove", layer, onPinMove);
        map.off("mouseleave", layer, onPinLeave);
      }
    };
  }, [map, store]);
}
