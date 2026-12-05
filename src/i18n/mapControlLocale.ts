import type { AppLanguage } from "../app/types";

// maplibre ships English labels only. They are tooltips and screen reader
// names of the map buttons, so they follow the app language.
export const MAP_CONTROL_LOCALE: Record<AppLanguage, Record<string, string>> = {
  pl: {
    "AttributionControl.ToggleAttribution": "Pokaż źródła mapy",
    "AttributionControl.MapFeedback": "Zgłoś błąd mapy",
    "NavigationControl.ResetBearing": "Ustaw północ u góry",
    "NavigationControl.ZoomIn": "Przybliż",
    "NavigationControl.ZoomOut": "Oddal",
    "Map.Title": "Mapa",
  },
  en: {
    "AttributionControl.ToggleAttribution": "Show map sources",
    "NavigationControl.ResetBearing": "Reset north to the top",
    "NavigationControl.ZoomIn": "Zoom in",
    "NavigationControl.ZoomOut": "Zoom out",
    "Map.Title": "Map",
  },
};
