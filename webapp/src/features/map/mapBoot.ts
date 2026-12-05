import { mapProviderIdForTheme, resolveMapThemeTone } from "@shared/features/map/mapTheme";

import { storedThemeMode } from "../../app/storedThemeMode";
import { defaultAppLanguage } from "../../i18n/defaultAppLanguage";
import { MAP_PROVIDERS } from "../../lib/config";
import { createMapHandle, type MapHandle } from "./mapHandle";
import { readStoredMapStyle } from "./mapStyleSource";

let booted: MapHandle | null = null;

// Starts the map as soon as the bundle runs, under the boot splash, so tiles
// are drawn by the time sign-in state arrives. The map screen adopts it.
// The style inputs here are the same ones the screen computes on first render.
//
// Only for a returning visitor, whose style is stored and whose first tiles
// are in the browser cache. On a first visit the tiles would compete for
// bandwidth with the sign-in scripts and keep the splash up longer.
export function startBootMap() {
  try {
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const themeMode = storedThemeMode();
    const providerId = mapProviderIdForTheme(themeMode, dark);
    const provider = MAP_PROVIDERS.find((candidate) => candidate.id === providerId) ?? MAP_PROVIDERS[0];
    if (!readStoredMapStyle(provider.id)) return;
    const language = defaultAppLanguage();
    const handle = createMapHandle(document.body, language, "map-host map-host-boot");
    handle.selectStyle({ provider, tone: resolveMapThemeTone(themeMode, dark), language });
    booted = handle;
  } catch (error) {
    // No WebGL2: the map screen tries again and shows the notice.
    console.warn("Boot map initialization failed:", error);
  }
}

export function takeBootMap() {
  const handle = booted;
  booted = null;
  return handle;
}
