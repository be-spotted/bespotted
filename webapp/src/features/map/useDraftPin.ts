import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MaplibreMap } from "maplibre-gl";

import { pinElement } from "./mapPinElement";

type DraftPinOptions = {
  placing: boolean;
  label: string;
  coordinate: [number, number];
  // The place a post at this point goes to, as a key.
  placeKeyAt: (coordinate: [number, number]) => string | null;
  // While dragging, only when the point crosses into another place, so the
  // place row and the circles follow without a render on every frame.
  onCrossPlace: (coordinate: [number, number]) => void;
  onDrop: (coordinate: [number, number]) => void;
};

const lngLatOf = (marker: maplibregl.Marker): [number, number] => {
  const next = marker.getLngLat();
  return [next.lng, next.lat];
};

// The new post's pin, dragged to choose its place.
export function useDraftPin(map: MaplibreMap | null, options: DraftPinOptions) {
  const latest = useRef(options);
  latest.current = options;
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const dragging = useRef(false);
  const { placing, label, coordinate } = options;

  useEffect(() => {
    if (!map || !placing) return;
    const marker = new maplibregl.Marker({ element: pinElement("draft-pin", label), anchor: "bottom", draggable: true })
      .setLngLat(latest.current.coordinate)
      .addTo(map);
    let placeKey: string | null = null;
    let frame = 0;
    marker.on("dragstart", () => {
      dragging.current = true;
      marker.getElement().classList.add("is-dragging");
      placeKey = latest.current.placeKeyAt(lngLatOf(marker));
    });
    marker.on("drag", () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const point = lngLatOf(marker);
        const key = latest.current.placeKeyAt(point);
        if (key === placeKey) return;
        placeKey = key;
        latest.current.onCrossPlace(point);
      });
    });
    marker.on("dragend", () => {
      cancelAnimationFrame(frame);
      frame = 0;
      dragging.current = false;
      marker.getElement().classList.remove("is-dragging");
      latest.current.onDrop(lngLatOf(marker));
    });
    markerRef.current = marker;
    return () => {
      cancelAnimationFrame(frame);
      dragging.current = false;
      marker.remove();
      markerRef.current = null;
    };
  }, [map, placing, label]);

  useEffect(() => {
    if (!dragging.current) markerRef.current?.setLngLat(coordinate);
  }, [coordinate]);
}
