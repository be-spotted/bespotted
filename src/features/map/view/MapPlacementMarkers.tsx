import { ViewAnnotation } from "@maplibre/maplibre-react-native";
import React, { useEffect, useRef, useState } from "react";

import { DraftLocationLabel } from "./DraftLocationMarker";
import { MapPin } from "./MapPin";
import { PlacingCircleLayers } from "./PlacingCircleLayers";
import type { PlacingCircles } from "./usePlacingCircles";

type MapPlacementMarkersProps = {
  circles: PlacingCircles;
  draftCoordinate: [number, number];
  draftLabel: string;
  // The map's own tone (the Map setting) for the label's glass.
  lightMap: boolean;
  noteLocationInteraction: () => void;
  // While dragging, only when the pin crosses into another place, so the
  // place row and the circles follow without a render on every frame.
  onDraftCrossed: (coordinate: [number, number]) => void;
  onDraftDropped: (coordinate: [number, number]) => void;
  placing: boolean;
  searchedPlace: [number, number] | null;
};

// A searched place and the pin of a post being placed with the circles of
// the places around it (the person's position is UserLocationLayers).
export function MapPlacementMarkers({
  circles,
  draftCoordinate,
  draftLabel,
  lightMap,
  noteLocationInteraction,
  onDraftCrossed,
  onDraftDropped,
  placing,
  searchedPlace,
}: MapPlacementMarkersProps) {
  // The pin keeps its own point while dragged and until the dropped point
  // comes back as the draft's: the point of a crossing would set it back.
  const [held, setHeld] = useState<{ at: [number, number]; dragging: boolean } | null>(null);
  const placeKey = useRef<string | null>(null);
  useEffect(() => setHeld((current) => (current?.dragging ? current : null)), [draftCoordinate]);
  // The pin leaves the map mid-drag with no drag end when placing stops.
  useEffect(() => {
    if (!placing) setHeld(null);
  }, [placing]);
  return (
    <>
      {searchedPlace && !placing && (
        <ViewAnnotation id="searched-place" lngLat={searchedPlace} anchor="bottom">
          <MapPin />
        </ViewAnnotation>
      )}
      {placing && circles.shapes ? <PlacingCircleLayers shapes={circles.shapes} light={lightMap} /> : null}
      {placing && (
        <ViewAnnotation
          id="draft-location"
          lngLat={held?.at ?? draftCoordinate}
          anchor="bottom"
          draggable
          onDragStart={(event) => {
            noteLocationInteraction();
            setHeld({ at: draftCoordinate, dragging: true });
            placeKey.current = circles.placeKeyAt(event.nativeEvent.lngLat as [number, number]);
          }}
          onDrag={(event) => {
            const point = event.nativeEvent.lngLat as [number, number];
            const key = circles.placeKeyAt(point);
            if (key === placeKey.current) return;
            placeKey.current = key;
            onDraftCrossed(point);
          }}
          onDragEnd={(event) => {
            const point = event.nativeEvent.lngLat as [number, number];
            setHeld({ at: point, dragging: false });
            noteLocationInteraction();
            onDraftDropped(point);
          }}
        >
          <MapPin />
        </ViewAnnotation>
      )}
      {placing && !held?.dragging && <DraftLocationLabel coordinate={draftCoordinate} label={draftLabel} light={lightMap} />}
    </>
  );
}
