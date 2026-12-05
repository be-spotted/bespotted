import { useEffect, useRef } from "react";
import type { GeoJSONSource, Map as MaplibreMap } from "maplibre-gl";
import type { FeatureCollection, Polygon } from "geojson";

import { circleRing } from "@shared/features/map/hubCircle";

import { SPOT_BODY_LAYERS } from "./mapLayers";

export type HubCircle = { latitude: number; longitude: number; radiusMeters: number };

// range: where a new post would land. other: the places around it, faint,
// so overlaps show.
type HubCircleTone = "range" | "other";

const TONES: Record<HubCircleTone, { fill: number; line: number; width: number; dashed: boolean }> = {
  range: { fill: 0.1, line: 0.7, width: 1.5, dashed: false },
  other: { fill: 0.06, line: 0.45, width: 1, dashed: true },
};

const FADE_MS = 220;
const FALLBACK_ACCENT = "#b39fef";

const fadeMs = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 0 : FADE_MS;

// maplibre needs a concrete color, so read the theme token when drawing.
const accentColor = () =>
  getComputedStyle(document.documentElement).getPropertyValue("--bs-accent").trim() || FALLBACK_ACCENT;

const fillId = (setId: string) => `${setId}-fill`;
const lineId = (setId: string) => `${setId}-line`;

const collectionOf = (circles: HubCircle[]): FeatureCollection<Polygon> => ({
  type: "FeatureCollection",
  features: circles.map((circle) => ({
    type: "Feature",
    properties: {},
    geometry: { type: "Polygon", coordinates: [circleRing(circle, circle.radiusMeters)] },
  })),
});

const setOpacity = (map: MaplibreMap, setId: string, tone: HubCircleTone, shown: boolean) => {
  const { fill, line } = TONES[tone];
  if (map.getLayer(fillId(setId))) map.setPaintProperty(fillId(setId), "fill-opacity", shown ? fill : 0);
  if (map.getLayer(lineId(setId))) map.setPaintProperty(lineId(setId), "line-opacity", shown ? line : 0);
};

// Adds the source and its two layers under the post pins, or updates the
// data when they exist. Returns false while the style is still loading.
function drawHubCircles(map: MaplibreMap, setId: string, tone: HubCircleTone, circles: HubCircle[]) {
  const data = collectionOf(circles);
  const source = map.getSource(setId) as GeoJSONSource | undefined;
  if (source) {
    source.setData(data);
    return true;
  }
  const { width, dashed } = TONES[tone];
  const color = accentColor();
  const transition = { duration: fadeMs(), delay: 0 };
  const beforeId = SPOT_BODY_LAYERS.find((layer) => map.getLayer(layer));
  try {
    map.addSource(setId, { type: "geojson", data });
    map.addLayer(
      {
        id: fillId(setId),
        type: "fill",
        source: setId,
        paint: { "fill-color": color, "fill-opacity": 0, "fill-opacity-transition": transition },
      },
      beforeId,
    );
    map.addLayer(
      {
        id: lineId(setId),
        type: "line",
        source: setId,
        paint: {
          "line-color": color,
          "line-width": width,
          "line-opacity": 0,
          "line-opacity-transition": transition,
          ...(dashed ? { "line-dasharray": [2, 2] } : {}),
        },
      },
      beforeId,
    );
  } catch {
    removeHubCircles(map, setId);
    return false;
  }
  requestAnimationFrame(() => setOpacity(map, setId, tone, true));
  return true;
}

function removeHubCircles(map: MaplibreMap, setId: string) {
  try {
    if (map.getLayer(lineId(setId))) map.removeLayer(lineId(setId));
    if (map.getLayer(fillId(setId))) map.removeLayer(fillId(setId));
    if (map.getSource(setId)) map.removeSource(setId);
  } catch {
    // The map is being torn down or its style swapped; nothing is left to remove.
  }
}

// Draws circles while there are any, fades them out when the list empties,
// draws them again after a style reload and removes them on unmount.
// `colorKey` redraws them when the theme changes the accent.
export function useHubCircleLayer(
  map: MaplibreMap | null,
  setId: string,
  tone: HubCircleTone,
  circles: HubCircle[],
  colorKey = "",
) {
  const latest = useRef(circles);
  latest.current = circles;

  useEffect(() => {
    if (!map) return;
    const redraw = () => {
      if (latest.current.length) drawHubCircles(map, setId, tone, latest.current);
    };
    map.on("style.load", redraw);
    return () => {
      map.off("style.load", redraw);
      removeHubCircles(map, setId);
    };
  }, [map, setId, tone]);

  const drawnColorKey = useRef(colorKey);
  useEffect(() => {
    if (!map) return;
    if (circles.length) {
      if (drawnColorKey.current !== colorKey) removeHubCircles(map, setId);
      drawnColorKey.current = colorKey;
      drawHubCircles(map, setId, tone, circles);
      setOpacity(map, setId, tone, true);
      return;
    }
    if (!map.getSource(setId)) return;
    setOpacity(map, setId, tone, false);
    const timer = setTimeout(() => removeHubCircles(map, setId), fadeMs());
    return () => clearTimeout(timer);
  }, [circles, colorKey, map, setId, tone]);
}
