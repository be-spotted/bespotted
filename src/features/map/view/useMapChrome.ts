import type { StyleSpecification } from "@maplibre/maplibre-react-native";
import { useMemo } from "react";

import type { AppThemeMode, FeedSheetLevel } from "../../../app/types";
import { mapIsLight } from "../mapStyleFallback";
import { resolveMapThemeTone } from "../mapTheme";
import type { MapSize } from "../spotNotePlacement";
import { compassPlace, isShortScreen, mapControlBoxes } from "./mapControls";
import { MAP_TOP_BAR_HEIGHT } from "./useSpotOverlays";

type MapChromeInput = {
  covered: boolean;
  dark: boolean;
  feedSheetHeight: number;
  feedSheetLevel: FeedSheetLevel;
  mapSize: MapSize | null;
  mapStyle: StyleSpecification | string;
  placing: boolean;
  provider: { dark: boolean };
  readOnlyGuest: boolean;
  themeMode: AppThemeMode;
  topUiInset?: number;
};

// What floats over the map and the map's own tone: where the compass sits,
// the boxes place names keep clear of, and whether labels and pins are light.
export function useMapChrome(input: MapChromeInput) {
  const { covered, feedSheetHeight, feedSheetLevel, mapSize, placing, readOnlyGuest, topUiInset } = input;
  const mapHeight = mapSize?.height ?? 0;
  const compass = useMemo(() => compassPlace(mapHeight || Number.POSITIVE_INFINITY, MAP_TOP_BAR_HEIGHT), [mapHeight]);
  const controls = useMemo(
    () =>
      mapSize
        ? mapControlBoxes({
            size: mapSize,
            topInset: topUiInset ?? 0,
            compass: covered ? null : compass,
            sheetTop: mapSize.height - feedSheetHeight,
            locate: feedSheetLevel === "peek" && !placing,
            add: !readOnlyGuest && !placing,
            row: isShortScreen(mapSize.height),
          })
        : [],
    [compass, covered, feedSheetHeight, feedSheetLevel, mapSize, placing, readOnlyGuest, topUiInset],
  );
  const lightMap = mapIsLight(input.mapStyle, input.provider, resolveMapThemeTone(input.themeMode, input.dark));
  return { compass, controls, lightMap };
}
