import * as maplibregl from "maplibre-gl";
import type { Map as MaplibreMap, StyleSpecification } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";

import { offlineMapStyle } from "@shared/features/map/mapStyleFallback";
import { fetchTunedMapStyle } from "@shared/features/map/mapStyleTuning";
import type { MapThemeTone } from "@shared/features/map/mapTheme";

import { TILE_BASE_URL } from "../../config";
import type { PanelTheme } from "../../shell/usePanelTheme";
import { HOME_CENTER, HOME_ZOOM } from "./mapBounds";

// maplibre-gl 6 loads its worker from a sibling URL that the bundle does not
// emit; ship it as an asset, as the web app does.
maplibregl.setWorkerUrl(workerUrl);

// The web app's map: OpenFreeMap first, the API's tile gateway second, both
// tuned by the shared style tuning so the panel map looks like the app's.
const STYLE_URLS: Record<PanelTheme, [string, string]> = {
  dark: ["https://tiles.openfreemap.org/styles/dark", `${TILE_BASE_URL}/styles/dark`],
  light: ["https://tiles.openfreemap.org/styles/liberty", `${TILE_BASE_URL}/styles/liberty`],
};

type Fetch = (urls: [string, string], tone: MapThemeTone, language: "pl") => Promise<StyleSpecification | null>;
const fetchStyle = fetchTunedMapStyle as unknown as Fetch;
const offline = offlineMapStyle as unknown as (tone: MapThemeTone) => StyleSpecification;

// Offline: neither source answered, so the map is a plain background.
export async function loadPanelStyle(theme: PanelTheme): Promise<{ style: StyleSpecification; offline: boolean }> {
  const style = await fetchStyle(STYLE_URLS[theme], theme, "pl");
  return style ? { style, offline: false } : { style: offline(theme), offline: true };
}

/** Throws when the browser has no WebGL2. */
export function createPanelMap(container: HTMLElement, theme: PanelTheme): MaplibreMap {
  const map = new maplibregl.Map({
    container,
    style: offline(theme),
    center: HOME_CENTER,
    zoom: HOME_ZOOM,
    maxZoom: 18,
    pitchWithRotate: false,
    dragRotate: false,
    attributionControl: { compact: true },
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  return map;
}
