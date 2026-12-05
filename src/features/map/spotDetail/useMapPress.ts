import type { CameraRef, MapRef } from "@maplibre/maplibre-react-native";
import type { Feature } from "geojson";
import { useCallback, type RefObject } from "react";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import { centerAboveSheet, composerSheetStops } from "../../spots/composerSheetStops";
import { MAP_COPY } from "../mapCopy";
import { composerSheet } from "../slots/composerSheetHeight";
import { isSpotOrClusterFeature, nearestSpotInReach } from "./spotDetailLogic";
import { useStableCallback } from "../../../lib/useStableCallback";

// The map's own markers: a tap on one is handled by the map layer (groups zoom
// in, places open), and the posts inside a group have no pin to tap.
export type MapPressMarkers = {
  press: (feature: Feature) => boolean;
  // The marker is only near the tap: a square acts as a tap on it, a pin comes
  // into view with its card and never opens its post.
  pressNear: (feature: Feature) => boolean;
  selectSpot: (spot: SpotWithMetrics) => void;
  hiddenSpotIds: ReadonlySet<string>;
};

// As far as the pins' source takes a tap (MapLayerSection hitbox), for a tap
// a view over the map kept from it.
const FINGER_REACH = 18;
// How far from a marker a tap still finds it, as on the web (queryFeaturesNear).
const NEAR_REACH = 48;

export type MapPressEvent = {
  nativeEvent: {
    features?: Feature[];
    // The view over the map the tap landed on (a Marker's id).
    id?: string;
    lngLat?: number[];
    point?: [number, number];
  };
  markers?: MapPressMarkers;
};

export type MapPressInput = {
  bottomUiInset: number;
  camera: RefObject<CameraRef | null>;
  composer: boolean;
  editingSpot: SpotWithMetrics | null;
  mapZoomRef: RefObject<number | null>;
  windowHeight: number;
  distanceFromCoordinateKm: (spot: SpotWithMetrics, lngLat: number[]) => number;
  fullScreenOpen: boolean;
  language: AppLanguage;
  map: RefObject<MapRef | null>;
  placing: boolean;
  setDraftCoordinate: (coordinate: [number, number]) => void;
  setDraftPlaceName: (name: string | null) => void;
  setSnack: (message: string) => void;
  spotsWithMetrics: SpotWithMetrics[];
};

export function useMapPress({
  bottomUiInset,
  camera,
  composer,
  editingSpot,
  mapZoomRef,
  windowHeight,
  distanceFromCoordinateKm,
  fullScreenOpen,
  language,
  map,
  placing,
  setDraftCoordinate,
  setDraftPlaceName,
  setSnack,
  spotsWithMetrics,
}: MapPressInput) {
  const copy = MAP_COPY[language];

  const markerAround = useCallback(
    async ([x, y]: [number, number], reach: number) => {
      const features = await map.current?.queryRenderedFeatures([
        [x - reach, y - reach],
        [x + reach, y + reach],
      ]);
      return features?.find(isSpotOrClusterFeature);
    },
    [map],
  );

  const handleMapPress = useCallback(
    async (event: MapPressEvent) => {
      if (fullScreenOpen) return;
      const featureFromEvent = event.nativeEvent.features?.[0];
      const { lngLat, point } = event.nativeEvent;
      if (placing) {
        if (lngLat) {
          const next = lngLat as [number, number];
          setDraftCoordinate(next);
          setDraftPlaceName(null);
          // The new post's form is docked under the map: the pin goes to the
          // middle of the map left above it.
          const zoom = mapZoomRef.current;
          const docked = composer && !editingSpot && typeof zoom === "number";
          const sheet = composerSheet.height() ?? composerSheetStops(windowHeight, bottomUiInset).expanded;
          camera.current?.flyTo({ center: docked ? centerAboveSheet(next, zoom, sheet) : next, duration: 260 });
        }
        return;
      }
      const { markers } = event;
      if (!markers) return;
      if (featureFromEvent) {
        markers.press(featureFromEvent);
        return;
      }
      if (!point) return;
      try {
        const under = event.nativeEvent.id ? await markerAround(point, FINGER_REACH) : undefined;
        if (under && markers.press(under)) return;
        const near = await markerAround(point, NEAR_REACH);
        if (near && markers.pressNear(near)) return;
      } catch {
        setSnack(copy.mapOpenSpotFailed);
      }
      if (!lngLat) return;
      const nearest = nearestSpotInReach(spotsWithMetrics, (spot) => distanceFromCoordinateKm(spot, lngLat), new Set(markers.hiddenSpotIds));
      if (nearest) markers.selectSpot(nearest);
    },
    [
      bottomUiInset,
      camera,
      composer,
      copy,
      distanceFromCoordinateKm,
      editingSpot,
      fullScreenOpen,
      mapZoomRef,
      markerAround,
      placing,
      setDraftCoordinate,
      setDraftPlaceName,
      setSnack,
      spotsWithMetrics,
      windowHeight,
    ],
  );

  const stableMapPress = useStableCallback(handleMapPress);

  return { handleMapPress: stableMapPress };
}
