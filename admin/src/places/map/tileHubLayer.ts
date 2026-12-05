import { useEffect, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { FilterSpecification, MapLayerMouseEvent, Map as MaplibreMap, MapMouseEvent } from "maplibre-gl";

import { PLACE_HUB_POI_FILTER } from "@shared/features/map/placeHubPoi";
import { PLACE_HUB_MIN_ZOOM } from "@shared/features/map/placeHubs";

import { tileHubOf, type TileHub } from "../tileHubs";

// The vector tiles' source in the OpenFreeMap styles; the offline style has none.
const TILE_SOURCE = "openmaptiles";
const LAYER = "panel-tile-hubs";
const PICK_RADIUS_PX = 8;

const token = (name: string, fallback: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

// A dot on every map place that can be a hub, from the zoom hubs start at.
// It covers the basemap's icon on that point; the name sits below the icon.
function addLayer(map: MaplibreMap) {
  if (!map.getSource(TILE_SOURCE) || map.getLayer(LAYER)) return;
  map.addLayer({
    id: LAYER,
    type: "circle",
    source: TILE_SOURCE,
    "source-layer": "poi",
    minzoom: PLACE_HUB_MIN_ZOOM,
    filter: PLACE_HUB_POI_FILTER as FilterSpecification,
    paint: {
      "circle-radius": 6,
      "circle-color": token("--bs-accent", "#b39fef"),
      "circle-opacity": 0.9,
      "circle-stroke-width": 2,
      "circle-stroke-color": token("--bs-canvas", "#000000"),
    },
  });
}

// The map hub nearest the pointer, or null.
export function tileHubAt(map: MaplibreMap, event: MapMouseEvent): TileHub | null {
  if (!map.getLayer(LAYER)) return null;
  const { x, y } = event.point;
  const hits = map.queryRenderedFeatures(
    [
      [x - PICK_RADIUS_PX, y - PICK_RADIUS_PX],
      [x + PICK_RADIUS_PX, y + PICK_RADIUS_PX],
    ],
    { layers: [LAYER] },
  );
  let best: { hub: TileHub; distance: number } | null = null;
  for (const hit of hits) {
    if (hit.geometry.type !== "Point") continue;
    const hub = tileHubOf(hit.properties ?? {}, hit.geometry.coordinates);
    if (!hub) continue;
    const point = map.project([hub.longitude, hub.latitude]);
    const distance = Math.hypot(point.x - x, point.y - y);
    if (!best || distance < best.distance) best = { hub, distance };
  }
  return best?.hub ?? null;
}

// Keeps the dots through style swaps, names the one under the pointer (the
// basemap leaves most of these names out) and says whether the map is close
// enough to show any.
export function useTileHubLayer(map: MaplibreMap | null, themeKey: string) {
  const [pickable, setPickable] = useState(false);

  useEffect(() => {
    if (!map) return;
    const draw = () => {
      try {
        addLayer(map);
      } catch {
        // The style is still loading; "style.load" draws again.
      }
    };
    const zoom = () => setPickable(map.getZoom() >= PLACE_HUB_MIN_ZOOM);
    const label = document.createElement("div");
    label.className = "map-label map-label-hover";
    let hover: maplibregl.Marker | null = null;
    const pointer = (event: MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      const hub = feature?.geometry.type === "Point" ? tileHubOf(feature.properties ?? {}, feature.geometry.coordinates) : null;
      if (!hub) return;
      map.getCanvas().style.cursor = "pointer";
      label.textContent = hub.name;
      hover ??= new maplibregl.Marker({ element: label, anchor: "bottom", offset: [0, -8] });
      hover.setLngLat([hub.longitude, hub.latitude]).addTo(map);
    };
    const plain = () => {
      map.getCanvas().style.cursor = "";
      hover?.remove();
    };
    map.on("styledata", draw);
    map.on("zoomend", zoom);
    map.on("mousemove", LAYER, pointer);
    map.on("mouseleave", LAYER, plain);
    draw();
    zoom();
    return () => {
      map.off("styledata", draw);
      map.off("zoomend", zoom);
      map.off("mousemove", LAYER, pointer);
      map.off("mouseleave", LAYER, plain);
      hover?.remove();
    };
  }, [map, themeKey]);

  return pickable;
}

// The picked map hub as a selected pill on its point.
export function usePickedHubMarker(map: MaplibreMap | null, picked: TileHub | null) {
  useEffect(() => {
    if (!map || !picked) return;
    const element = document.createElement("div");
    element.className = "map-label is-selected";
    element.textContent = picked.name;
    const marker = new maplibregl.Marker({ element, anchor: "bottom", offset: [0, -8] })
      .setLngLat([picked.longitude, picked.latitude])
      .addTo(map);
    return () => {
      marker.remove();
    };
  }, [map, picked]);
}
