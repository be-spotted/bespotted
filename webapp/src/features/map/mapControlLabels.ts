import type { AppLanguage } from "@shared/app/types";
import { MAP_CONTROL_LOCALE } from "@shared/i18n/mapControlLocale";

const LABELLED: readonly [selector: string, key: string][] = [
  [".maplibregl-ctrl-compass", "NavigationControl.ResetBearing"],
  [".maplibregl-ctrl-zoom-in", "NavigationControl.ZoomIn"],
  [".maplibregl-ctrl-zoom-out", "NavigationControl.ZoomOut"],
  [".maplibregl-ctrl-attrib-button", "AttributionControl.ToggleAttribution"],
];

// maplibre reads its locale only when a control is built, so a language
// switch relabels the buttons and the map itself in place.
export function labelMapControls(container: HTMLElement, language: AppLanguage) {
  const locale = MAP_CONTROL_LOCALE[language];
  for (const [selector, key] of LABELLED) {
    const label = locale[key];
    if (!label) continue;
    for (const element of container.querySelectorAll<HTMLElement>(selector)) {
      element.title = label;
      element.setAttribute("aria-label", label);
    }
  }
  const title = locale["Map.Title"];
  if (title) container.querySelector(".maplibregl-canvas")?.setAttribute("aria-label", title);
}
