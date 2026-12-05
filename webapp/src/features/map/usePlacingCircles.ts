import { useEffect, useMemo, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MaplibreMap } from "maplibre-gl";

import { pointAtBearing } from "@shared/features/map/hubCircle";
import { hubReachMeters, type HubPlace, type PlaceHubOverride } from "@shared/features/map/placeHubs";
import { placingCircles, type PlacingCircle } from "@shared/features/map/placingCircles";

import { useHubCircleLayer, type HubCircle } from "./hubCircleLayers";
import { useHubMarkerClass } from "./useHubMarkerClass";

const AIM_SET = "hub-aim";

type PlacingCircleOptions = {
  coordinate: [number, number];
  overrides: PlaceHubOverride[];
  // The place the new post goes to, which the map draws on its own.
  target: HubPlace | null;
  colorKey: string;
};

type CircleLabel = { id: string; name: string; latitude: number; longitude: number; radiusMeters: number; target: boolean };

const labelElement = () => {
  const root = document.createElement("div");
  root.className = "hub-circle-label";
  const text = document.createElement("span");
  text.className = "hub-circle-label-text md-label-small";
  root.appendChild(text);
  return root;
};

// Each name sits under its circle's bottom edge, clear of the place's own
// square over the center and of the pin's note above the pin.
function useCircleLabels(map: MaplibreMap | null, labels: CircleLabel[]) {
  const markers = useRef(new Map<string, maplibregl.Marker>());
  useEffect(() => {
    if (!map) return;
    const wanted = new Set(labels.map((label) => label.id));
    for (const [id, marker] of markers.current) {
      if (wanted.has(id)) continue;
      marker.remove();
      markers.current.delete(id);
    }
    for (const label of labels) {
      const edge = pointAtBearing(label, label.radiusMeters, Math.PI);
      let marker = markers.current.get(label.id);
      if (marker) marker.setLngLat([edge.longitude, edge.latitude]);
      else {
        marker = new maplibregl.Marker({ element: labelElement(), anchor: "top" })
          .setLngLat([edge.longitude, edge.latitude])
          .addTo(map);
        markers.current.set(label.id, marker);
      }
      const element = marker.getElement();
      element.classList.toggle("is-target", label.target);
      const text = element.firstElementChild;
      if (text) text.textContent = label.name;
    }
  }, [labels, map]);
  useEffect(
    () => () => {
      for (const marker of markers.current.values()) marker.remove();
      markers.current.clear();
    },
    [map],
  );
}

// While a new post is placed: the places an admin added that its pin could go
// to, faint, with their names, so moving the pin from a campus into one of its
// buildings is a visible choice. The place it goes to gets its name too.
export function usePlacingCircles(map: MaplibreMap | null, options: PlacingCircleOptions | null) {
  const longitude = options?.coordinate[0];
  const latitude = options?.coordinate[1];
  const target = options?.target ?? null;
  const overrides = options?.overrides;
  const targetId = target?.radiusMeters ? (target.overrideId ?? null) : null;
  const found = useMemo<PlacingCircle[]>(
    () =>
      overrides && latitude !== undefined && longitude !== undefined
        ? placingCircles({ latitude, longitude }, overrides, targetId)
        : [],
    [latitude, longitude, overrides, targetId],
  );
  // The pin moves often; the circles change only when the set does.
  const foundKey = found
    .map(({ id, latitude: lat, longitude: lng, radiusMeters, name }) => `${id}:${lat}:${lng}:${radiusMeters}:${name}`)
    .join("|");
  const others = useMemo<HubCircle[]>(() => found, [foundKey]);
  useHubCircleLayer(map, AIM_SET, "other", others, options?.colorKey);
  // Their labels name these places, so their hub squares drop the same name.
  useHubMarkerClass(map, others.length ? found.map((circle) => `place:custom:${circle.id}`) : null, "is-circled");

  const labels = useMemo<CircleLabel[]>(
    () => [
      ...(target
        ? [{ ...target, radiusMeters: hubReachMeters(target), target: true }]
        : []),
      ...found.map((circle) => ({ ...circle, target: false })),
    ],
    [foundKey, target],
  );
  useCircleLabels(map, labels);
}
