import type { StyleSpecification } from "@maplibre/maplibre-react-native";
import type { MapThemeTone } from "./mapTheme";

export type MapStyleProvider = {
  dark: boolean;
  fallbackUrl: string;
  url: string;
};

export type MapStyleState = {
  mapStyle: StyleSpecification | string;
  source: "primary" | "fallback" | "offline";
};

const OFFLINE_STYLE_NAME = "Bespotted offline map";

export const offlineMapStyle = (tone: MapThemeTone): StyleSpecification => ({
  version: 8,
  name: OFFLINE_STYLE_NAME,
  sources: {},
  layers: [
    {
      id: "bespotted-offline-background",
      type: "background",
      paint: {
        "background-color":
          tone === "oled"
            ? "#000000"
            : tone === "dark"
              ? "#2F3654"
              : "#E8E9FA",
      },
    },
  ],
});

export const initialMapStyleState = (
  provider: MapStyleProvider,
): MapStyleState => ({ mapStyle: provider.url, source: "primary" });

export const nextMapStyleState = (
  current: MapStyleState,
  provider: MapStyleProvider,
  tone: MapThemeTone,
): MapStyleState => {
  if (current.source === "primary") {
    return { mapStyle: provider.fallbackUrl, source: "fallback" };
  }
  return { mapStyle: offlineMapStyle(tone), source: "offline" };
};

// Each style the map is given gets a new number, and the map is keyed by it
// (MapLayerSection): a mounted map never sees its style change. MapLibre
// re-adds only sources on a style swap, so a layer mounted beside them would
// keep the old style's freed native layer, and removing it crashes.
export type VersionedStyle<State> = State & { version: number };

export const withStyleVersion = <State extends { mapStyle: unknown }>(
  previous: { version: number },
  next: State,
): VersionedStyle<State> => ({ ...next, version: previous.version + 1 });

export const mapStyleKeyOf = (state: { version: number }) => `style-${state.version}`;

// The map's own tone, which the Map setting can set apart from the app theme:
// the chosen style's, or the theme's for the offline background (webapp
// mapHandle.ts markMapTone). Labels and pins on the map follow it.
export const mapIsLight = (mapStyle: StyleSpecification | string, provider: Pick<MapStyleProvider, "dark">, tone: MapThemeTone) =>
  typeof mapStyle !== "string" && mapStyle.name === OFFLINE_STYLE_NAME ? tone === "light" : !provider.dark;
