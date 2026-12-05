import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MaplibreMap, MapMouseEvent } from "maplibre-gl";

import { bearingBetween, clampHubRadius, pointAtBearing } from "@shared/features/map/hubCircle";
import { metersBetween } from "@shared/features/map/placeHubs";

import { COPY } from "../../copy";
import type { DraftShape } from "./mapBounds";

export type ShapeChange = { latitude: number; longitude: number; radiusMeters?: number };

type Options = {
  // Changes when another place opens for editing; null while nothing is edited.
  editKey: string | null;
  shape: DraftShape | null;
  onChange: (change: ShapeChange) => void;
};

// A tap on a marker or a label reaches the map as a click as well.
export const fromMarker = (event: MapMouseEvent) =>
  event.originalEvent.target instanceof Element && event.originalEvent.target.closest(".maplibregl-marker") !== null;

const handleElement = (className: string, label: string) => {
  const element = document.createElement("div");
  element.className = className;
  element.title = label;
  element.setAttribute("aria-label", label);
  return element;
};

// The web app's place editor on the map (webapp useHubEditorMap), for the
// panel: a square marker drags the place, a round handle on the edge sizes a
// custom circle, and a click on the map moves the place there.
export function useEditHandles(map: MaplibreMap | null, { editKey, shape, onChange }: Options) {
  const latest = useRef({ shape, onChange });
  latest.current = { shape, onChange };
  const live = useRef({ bearing: Math.PI / 2, dragging: false });
  const markers = useRef<{ center: maplibregl.Marker | null; handle: maplibregl.Marker | null }>({ center: null, handle: null });

  const handlePoint = (current: DraftShape) => {
    const point = pointAtBearing(current, current.radiusMeters ?? 0, live.current.bearing);
    return [point.longitude, point.latitude] as [number, number];
  };

  useEffect(() => {
    if (!map || !editKey) return;
    const onClick = (event: MapMouseEvent) => {
      if (fromMarker(event)) return;
      latest.current.onChange({ latitude: event.lngLat.lat, longitude: event.lngLat.lng });
    };
    map.on("click", onClick);
    map.getCanvas().classList.add("is-placing");
    return () => {
      map.off("click", onClick);
      map.getCanvas().classList.remove("is-placing");
    };
  }, [editKey, map]);

  const hasShape = shape !== null;
  const custom = shape?.radiusMeters != null;
  useEffect(() => {
    const start = latest.current.shape;
    if (!map || !editKey || !start) return;
    live.current.bearing = Math.PI / 2;
    const center = new maplibregl.Marker({ element: handleElement("edit-center", COPY.placesDragCenter), draggable: true })
      .setLngLat([start.longitude, start.latitude])
      .addTo(map);
    let handle: maplibregl.Marker | null = null;
    if (start.radiusMeters != null) {
      handle = new maplibregl.Marker({ element: handleElement("edit-handle", COPY.placesDragRadius), draggable: true })
        .setLngLat(handlePoint(start))
        .addTo(map);
      const sized = handle;
      sized.on("dragstart", () => (live.current.dragging = true));
      sized.on("drag", () => {
        const current = latest.current.shape;
        if (!current) return;
        const point = sized.getLngLat();
        const target = { latitude: point.lat, longitude: point.lng };
        live.current.bearing = bearingBetween(current, target);
        latest.current.onChange({ ...current, radiusMeters: clampHubRadius(metersBetween(current, target)) });
      });
      sized.on("dragend", () => {
        live.current.dragging = false;
        const current = latest.current.shape;
        if (current) sized.setLngLat(handlePoint(current));
      });
    }
    center.on("dragstart", () => (live.current.dragging = true));
    center.on("drag", () => {
      const point = center.getLngLat();
      const current = latest.current.shape;
      if (handle && current) handle.setLngLat(handlePoint({ ...current, latitude: point.lat, longitude: point.lng }));
      latest.current.onChange({ latitude: point.lat, longitude: point.lng });
    });
    center.on("dragend", () => (live.current.dragging = false));
    markers.current = { center, handle };
    return () => {
      center.remove();
      handle?.remove();
      markers.current = { center: null, handle: null };
      live.current.dragging = false;
    };
  }, [editKey, map, hasShape, custom]);

  // Typed numbers move the markers; a drag in progress already placed them.
  useEffect(() => {
    const { center, handle } = markers.current;
    if (!shape || live.current.dragging) return;
    center?.setLngLat([shape.longitude, shape.latitude]);
    if (handle && shape.radiusMeters != null) handle.setLngLat(handlePoint(shape));
  }, [shape?.latitude, shape?.longitude, shape?.radiusMeters]);
}
