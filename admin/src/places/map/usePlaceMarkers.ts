import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MaplibreMap } from "maplibre-gl";

import { pointAtBearing } from "@shared/features/map/hubCircle";
import type { PlaceHubOverride } from "@shared/features/map/placeHubs";

import { COPY } from "../../copy";

type Props = {
  hubs: readonly PlaceHubOverride[];
  selectedId: string | null;
  // The place being edited moves with its draft, so its label is left out.
  editingId: string | null;
  onSelect: (id: string) => void;
};

const KIND_LABEL = { custom: COPY.placesKindCustom, rename: COPY.placesKindRename, hidden: COPY.placesKindHidden };

function labelElement(hub: PlaceHubOverride, selected: boolean, onSelect: (id: string) => void) {
  const element = document.createElement("button");
  element.type = "button";
  element.className = `map-label map-label-${hub.kind}${selected ? " is-selected" : ""}`;
  const text = hub.kind === "hidden" ? hub.sourceName ?? "" : hub.name ?? hub.sourceName ?? "";
  element.textContent = text;
  element.setAttribute("aria-label", `${text}: ${KIND_LABEL[hub.kind]}`);
  element.title = KIND_LABEL[hub.kind];
  element.addEventListener("click", (event) => {
    event.stopPropagation();
    onSelect(hub.id);
  });
  return element;
}

// Names as HTML labels: a custom circle's name sits on its top edge, so
// nested circles do not cover each other's labels; a renamed or hidden map
// hub is a pill on its own point.
export function usePlaceMarkers(map: MaplibreMap | null, { hubs, selectedId, editingId, onSelect }: Props) {
  const select = useRef(onSelect);
  select.current = onSelect;

  useEffect(() => {
    if (!map) return;
    const markers = hubs
      .filter((hub) => hub.id !== editingId)
      .map((hub) => {
        const custom = hub.kind === "custom" && hub.radiusMeters;
        const point = custom ? pointAtBearing(hub, hub.radiusMeters ?? 0, 0) : hub;
        return new maplibregl.Marker({
          element: labelElement(hub, hub.id === selectedId, (id) => select.current(id)),
          anchor: custom ? "bottom" : "center",
        })
          .setLngLat([point.longitude, point.latitude])
          .addTo(map);
      });
    return () => markers.forEach((marker) => marker.remove());
  }, [map, hubs, selectedId, editingId]);
}
