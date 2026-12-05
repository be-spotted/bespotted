import * as maplibregl from "maplibre-gl";
import "../../lib/maplibreWorker";
import type { Map as MaplibreMap, StyleSpecification } from "maplibre-gl";

import type { AppLanguage } from "@shared/app/types";
import { countryCamera, type CameraInsets } from "@shared/features/map/countryCamera";
import { FEED_PEEK_HEIGHT } from "@shared/features/map/feed/sheetStops";
import { offlineMapStyle, type MapStyleProvider } from "@shared/features/map/mapStyleFallback";
import { resolveTuningTone, tuneMapStyle } from "@shared/features/map/mapStyleTuning";
import type { MapThemeTone } from "@shared/features/map/mapTheme";
import { MAP_CONTROL_LOCALE } from "@shared/i18n/mapControlLocale";

import { WIDE_QUERY } from "../../ui/useIsWide";
import { fetchMapStyle, readStoredMapStyle, storeMapStyle } from "./mapStyleSource";
import { quietBasemap } from "@shared/features/map/quietBasemap";
import { openingMapCamera, START_PENDING_CLASS } from "./startCameraStore";
import { prefetchTiles } from "./tilePrefetch";
import { retryFailedTiles } from "./tileRetry";
import { showCoarseTilesWhileLoading } from "./coarseTiles";

// The farthest view keeps Poland clear of what floats over the map. Phone:
// the search and account buttons, the post cards, "+" and locate. Wide: the
// search and feed pills, "+" and locate, the sources line.
const PHONE_COUNTRY_INSETS: CameraInsets = { top: 72, right: 84, bottom: FEED_PEEK_HEIGHT + 12, left: 12 };
const WIDE_COUNTRY_INSETS: CameraInsets = { top: 112, right: 88, bottom: 44, left: 12 };

export type MapStyleSelection = {
  provider: MapStyleProvider & { id: string };
  tone: MapThemeTone;
  language: AppLanguage;
};

// One map with its own element, so it can start before React renders and be
// moved into the screen later without losing loaded tiles.
export type MapHandle = {
  map: MaplibreMap;
  container: HTMLDivElement;
  /** Called right before a new style replaces the current one. */
  onStyleChange: () => void;
  /** Called when no style could be loaded and the plain background is shown. */
  onUnavailable: () => void;
  styleLoaded: () => boolean;
  styleUnavailable: () => boolean;
  selectStyle: (selection: MapStyleSelection) => void;
  /** The current style failed to load: move on to the next source. */
  failStyle: () => void;
  remove: () => void;
};

const tune = tuneMapStyle as unknown as (
  style: StyleSpecification,
  tone: MapThemeTone,
  language: AppLanguage,
) => StyleSpecification;

/** Throws when the browser has no WebGL2. */
// The map's labels and pins take the map's tone, which the Map setting can
// set apart from the app theme (tokens.css html[data-map-tone], spotPinImages).
const markMapTone = (dark: boolean) => {
  document.documentElement.dataset.mapTone = dark ? "dark" : "light";
};

export function createMapHandle(
  parent: HTMLElement,
  language: AppLanguage,
  className = "map-host",
): MapHandle {
  const container = document.createElement("div");
  container.className = className;
  const start = openingMapCamera();
  if (start.decide) container.classList.add(START_PENDING_CLASS);
  parent.appendChild(container);
  let map: MaplibreMap;
  try {
    map = new maplibregl.Map({
      container,
      center: start.center,
      zoom: start.zoom,
      // The tiles end at 14 and nothing new shows past 18.
      maxZoom: 18,
      pitchWithRotate: false,
      attributionControl: { compact: true },
      locale: MAP_CONTROL_LOCALE[language],
    });
  } catch (error) {
    container.remove();
    throw error;
  }
  // On a phone the open sources line would cover the map's corner, so it
  // starts folded into its button.
  if (!window.matchMedia(WIDE_QUERY).matches)
    container.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
  retryFailedTiles(map);
  showCoarseTilesWhileLoading(map);
  prefetchTiles(map);
  const limitCamera = () => {
    const wide = window.matchMedia(WIDE_QUERY).matches;
    const camera = countryCamera(
      container.clientWidth,
      container.clientHeight,
      wide ? WIDE_COUNTRY_INSETS : PHONE_COUNTRY_INSETS,
    );
    if (!camera) return;
    map.setMinZoom(camera.minZoom);
    map.setMaxBounds(camera.maxBounds);
  };
  limitCamera();
  map.on("resize", limitCamera);

  let selected: MapStyleSelection | null = null;
  let selectedKey = "";
  let run = 0;
  let shownJson = "";
  let tier: "primary" | "fallback" | "offline" = "primary";
  let loaded = false;
  map.on("style.load", () => {
    loaded = true;
  });

  // A full replace, not a diff: a diff would drop the spot layers without
  // firing style.load, and they are only added back on that event.
  const setStyle = (style: StyleSpecification) => {
    loaded = false;
    handle.onStyleChange();
    map.setStyle(style, { diff: false });
  };
  const show = (raw: StyleSpecification, { provider, tone, language: lang }: MapStyleSelection) => {
    const json = JSON.stringify(raw);
    if (json === shownJson) return;
    shownJson = json;
    markMapTone(provider.dark);
    setStyle(quietBasemap(tune(raw, resolveTuningTone(provider.dark, tone), lang)));
  };
  const showOffline = (selection: MapStyleSelection) => {
    tier = "offline";
    shownJson = "";
    markMapTone(selection.tone !== "light");
    setStyle(offlineMapStyle(selection.tone) as unknown as StyleSpecification);
    handle.onUnavailable();
  };
  let fallbackLoading = false;
  const loadFallback = async (selection: MapStyleSelection, keepCurrent: boolean) => {
    const current = ++run;
    tier = "fallback";
    fallbackLoading = true;
    const fallback = await fetchMapStyle(selection.provider.fallbackUrl);
    if (current !== run) return;
    fallbackLoading = false;
    if (fallback) show(fallback, selection);
    else if (!keepCurrent) showOffline(selection);
  };

  const handle: MapHandle = {
    map,
    container,
    onStyleChange: () => undefined,
    onUnavailable: () => undefined,
    styleLoaded: () => loaded,
    styleUnavailable: () => tier === "offline",
    selectStyle: (selection) => {
      const { provider, tone, language: lang } = selection;
      const key = `${provider.id}|${resolveTuningTone(provider.dark, tone)}|${lang}`;
      if (key === selectedKey) return;
      selectedKey = key;
      selected = selection;
      shownJson = "";
      tier = "primary";
      fallbackLoading = false;
      const current = ++run;
      // The stored copy draws at once; the fetch below replaces it only when
      // the hosted style or its tile version changed.
      const stored = readStoredMapStyle(provider.id);
      if (stored) show(stored, selection);
      void fetchMapStyle(provider.url, { patient: !!stored }).then((fresh) => {
        if (current !== run) return;
        if (!fresh) return loadFallback(selection, !!stored);
        storeMapStyle(provider.id, fresh);
        show(fresh, selection);
      });
    },
    failStyle: () => {
      if (!selected || tier === "offline" || fallbackLoading) return;
      if (tier === "primary") void loadFallback(selected, false);
      else showOffline(selected);
    },
    remove: () => {
      run += 1;
      map.remove();
      container.remove();
    },
  };
  return handle;
}
