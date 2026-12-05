import { useEffect, useRef } from "react";
import type { FeatureCollection, Polygon } from "geojson";
import type { GeoJSONSource, Map as MaplibreMap, MapMouseEvent } from "maplibre-gl";

import { circleRing } from "@shared/features/map/hubCircle";

export type MapCircle = { id: string; latitude: number; longitude: number; radiusMeters: number };

const SOURCE = "panel-places";
const FILL = `${SOURCE}-fill`;
const LINE = `${SOURCE}-line`;
const FALLBACK_ACCENT = "#b39fef";

// maplibre needs concrete colors, so read the theme token when drawing.
const token = (name: string, fallback: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

const collection = (circles: readonly MapCircle[], selectedId: string | null): FeatureCollection<Polygon> => ({
  type: "FeatureCollection",
  // Larger circles first, so a nested circle draws over its parent.
  features: [...circles]
    .sort((a, b) => b.radiusMeters - a.radiusMeters)
    .map((circle) => ({
      type: "Feature",
      properties: { id: circle.id, radius: circle.radiusMeters, selected: circle.id === selectedId },
      geometry: { type: "Polygon", coordinates: [circleRing(circle, circle.radiusMeters)] },
    })),
});

function draw(map: MaplibreMap, circles: readonly MapCircle[], selectedId: string | null) {
  const data = collection(circles, selectedId);
  const source = map.getSource(SOURCE) as GeoJSONSource | undefined;
  if (source && map.getLayer(LINE)) {
    source.setData(data);
    return;
  }
  const accent = token("--bs-accent", FALLBACK_ACCENT);
  try {
    addLayers(map, data, accent);
  } catch {
    // The style is still loading; "style.load" draws again from scratch.
    for (const layer of [LINE, FILL]) if (map.getLayer(layer)) map.removeLayer(layer);
    if (map.getSource(SOURCE)) map.removeSource(SOURCE);
  }
}

function addLayers(map: MaplibreMap, data: FeatureCollection<Polygon>, accent: string) {
  map.addSource(SOURCE, { type: "geojson", data });
  map.addLayer({
    id: FILL,
    type: "fill",
    source: SOURCE,
    paint: { "fill-color": accent, "fill-opacity": ["case", ["get", "selected"], 0.24, 0.08] },
  });
  map.addLayer({
    id: LINE,
    type: "line",
    source: SOURCE,
    paint: {
      "line-color": accent,
      "line-width": ["case", ["get", "selected"], 3, 1.5],
      "line-opacity": ["case", ["get", "selected"], 1, 0.75],
    },
  });
}

// The smallest circle under the pointer, so a click inside a nested place
// picks the inner one.
export function circleAt(map: MaplibreMap, event: MapMouseEvent): string | null {
  if (!map.getLayer(FILL)) return null;
  const hits = map.queryRenderedFeatures(event.point, { layers: [FILL] });
  const smallest = hits.reduce<{ id: string; radius: number } | null>((best, hit) => {
    const id = String(hit.properties?.id ?? "");
    const radius = Number(hit.properties?.radius ?? Infinity);
    return id && (!best || radius < best.radius) ? { id, radius } : best;
  }, null);
  return smallest?.id ?? null;
}

// Draws the circles and keeps them through style swaps (theme changes).
export function usePlaceCircles(map: MaplibreMap | null, circles: readonly MapCircle[], selectedId: string | null, themeKey: string) {
  const latest = useRef({ circles, selectedId });
  latest.current = { circles, selectedId };

  useEffect(() => {
    if (!map) return;
    const redraw = () => draw(map, latest.current.circles, latest.current.selectedId);
    map.on("style.load", redraw);
    redraw();
    return () => {
      map.off("style.load", redraw);
    };
  }, [map, themeKey]);

  useEffect(() => {
    if (map) draw(map, circles, selectedId);
  }, [map, circles, selectedId]);
}
