import { useEffect, useMemo, useState, type RefObject } from "react";

import type { MapControls } from "../MapLayerSection";
import { offsetAboveSheet } from "@shared/features/map/feed/sheetStops";
import type { ComposerLevel } from "@shared/features/spots/composerSheetStops";

export { COMPOSER_LEVELS, type ComposerLevel } from "@shared/features/spots/composerSheetStops";

type ComposerStopsInput = {
  composer: boolean;
  draftCoordinate: [number, number];
  composerSnapPoints: { peek: number; expanded: number };
  mapRef: RefObject<MapControls | null>;
  placing: boolean;
  wide: boolean;
  windowHeight: number;
};

// Phones write a new post in a bottom sheet with the feed's stops, so the pin
// stays in the strip of map above it: half by default, peek while the pin is
// moved, full while typing. Wide screens and the post editor keep the panel.
export function useComposerStops({
  composer,
  draftCoordinate,
  composerSnapPoints,
  mapRef,
  placing,
  wide,
  windowHeight,
}: ComposerStopsInput) {
  const [composerLevel, setComposerLevel] = useState<ComposerLevel>("expanded");
  const composerDocked = placing && !wide;
  const composerStops = useMemo<Record<ComposerLevel, number>>(
    () => ({ ...composerSnapPoints, full: windowHeight }),
    [composerSnapPoints, windowHeight],
  );

  useEffect(() => {
    if (!composer) setComposerLevel("expanded");
  }, [composer]);

  const composerMapOffset = () =>
    composerDocked ? offsetAboveSheet(composerStops[composerLevel]) : undefined;

  // Back to the form: the pin goes to the map left above the raised sheet.
  const raiseComposer = () => {
    setComposerLevel("expanded");
    mapRef.current?.flyTo({
      center: draftCoordinate,
      duration: 300,
      offset: offsetAboveSheet(composerStops.expanded),
    });
  };

  return {
    composerDocked,
    composerLevel,
    composerMapOffset,
    composerStops,
    raiseComposer,
    setComposerLevel,
  };
}
