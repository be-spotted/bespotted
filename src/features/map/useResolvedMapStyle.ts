import AsyncStorage from "@react-native-async-storage/async-storage";
import type { StyleSpecification } from "@maplibre/maplibre-react-native";
import { useCallback, useEffect, useState } from "react";

import type { AppLanguage } from "../../app/types";
import { mapStyleKeyOf, nextMapStyleState, withStyleVersion, type MapStyleProvider, type MapStyleState, type VersionedStyle } from "./mapStyleFallback";
import { resolveTuningTone, tuneMapStyle } from "./mapStyleTuning";
import type { MapThemeTone } from "./mapTheme";
import { quietBasemap } from "./quietBasemap";

// The hosted style is kept on the device so the next run draws the quiet map
// from its first frame. It is stored untuned: tuning runs on read, so a release
// that changes the tuning needs no reset (the web keeps it the same way).
const STORE_PREFIX = "bespotted.mapStyle.v1:";
// A first run waits this long for the hosted style before the map shows the
// style's address and tunes it once it arrives.
const FIRST_STYLE_WAIT_MS = 1500;

type Pending = { mapStyle: null; source: "primary" };
type ResolvedState = VersionedStyle<MapStyleState | Pending>;

const isStyle = (value: unknown): value is StyleSpecification =>
  !!value && Array.isArray((value as StyleSpecification).layers) && (value as StyleSpecification).layers.length > 0;

const storedText = (providerUrl: string) => AsyncStorage.getItem(STORE_PREFIX + providerUrl).catch(() => null);

function parseStyle(text: string | null): StyleSpecification | null {
  try {
    const parsed: unknown = JSON.parse(text ?? "null");
    return isStyle(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export const storedStyle = async (providerUrl: string) => parseStyle(await storedText(providerUrl));

export async function fetchStyle(urls: readonly string[]): Promise<StyleSpecification | null> {
  for (const url of urls) {
    try {
      const response = await fetch(url);
      if (!response.ok) continue;
      const style: unknown = await response.json();
      if (isStyle(style)) return style;
    } catch {
      continue;
    }
  }
  return null;
}

export function quietStyle(raw: StyleSpecification, provider: MapStyleProvider, tone: MapThemeTone, language: AppLanguage) {
  return quietBasemap(tuneMapStyle(raw, resolveTuningTone(provider.dark, tone), language), { cityNamesBeforeAreas: false });
}

// The chosen light or dark map (the map style setting, as on the web) tuned
// for the theme, with the web's quiet rules: no region names, no lavender
// dots, grey place names (quietBasemap.ts). The stored copy shows at once,
// else the hosted one as soon as it arrives; mapStyle stays null until then,
// so the map does not draw the loud untuned style first.
export function useResolvedMapStyle(provider: MapStyleProvider, onUnavailable: () => void, tone: MapThemeTone, language: AppLanguage) {
  const [state, setState] = useState<ResolvedState>({ mapStyle: null, source: "primary", version: 0 });
  const showStyle = useCallback((next: MapStyleState) => setState((previous) => withStyleVersion(previous, next)), []);

  useEffect(() => {
    let live = true;
    let shown = false;
    const show = (raw: StyleSpecification) => {
      shown = true;
      if (live) showStyle({ mapStyle: quietStyle(raw, provider, tone, language), source: "primary" });
    };
    const fallback = setTimeout(() => {
      if (live && !shown) showStyle({ mapStyle: provider.url, source: "primary" });
    }, FIRST_STYLE_WAIT_MS);
    void (async () => {
      const text = await storedText(provider.url);
      const stored = parseStyle(text);
      if (stored) show(stored);
      const fresh = await fetchStyle([provider.url, provider.fallbackUrl]);
      if (!fresh) return;
      // Written only when it changed: a write holds the device storage queue,
      // and the start reads the kept feed list from it.
      const freshText = JSON.stringify(fresh);
      if (freshText !== text) void AsyncStorage.setItem(STORE_PREFIX + provider.url, freshText).catch(() => undefined);
      // A style shown already stays: a new style under a live map makes
      // MapLibre drop the app's own sources (the empty first-run map). The
      // fresh copy is kept for the next run.
      if (!shown) show(fresh);
    })();
    return () => {
      live = false;
      clearTimeout(fallback);
    };
  }, [language, provider, showStyle, tone]);

  const handleMapLoadFailure = useCallback(() => {
    if (state.mapStyle === null) return;
    const next = nextMapStyleState({ mapStyle: state.mapStyle, source: state.source }, provider, tone);
    showStyle(next);
    if (next.source === "offline") onUnavailable();
  }, [onUnavailable, provider, showStyle, state, tone]);

  // Changes only with the style itself, never with the settings that ask for
  // one: until the new style is ready the map keeps the old one, then starts
  // over with the new one (MapLayerSection keys the map by it).
  const mapStyleKey = mapStyleKeyOf(state);
  return { handleMapLoadFailure, mapStyle: state.mapStyle, mapStyleKey };
}
