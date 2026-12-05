import type { CameraRef, Map as MapView, MapRef } from "@maplibre/maplibre-react-native";
import type React from "react";
import type { MutableRefObject, RefObject } from "react";

import type { AppLanguage, AppThemeMode, FeedSheetLevel, SpotWithMetrics } from "../../../app/types";
import type { BespottedApi } from "../../../lib/api/client";
import type { MapPressEvent } from "../spotDetail/useMapPress";
import type { MapCity, MapGroup } from "./levelPress";

type MapViewProps = React.ComponentProps<typeof MapView>;

// What the map screen gives the map layer.
export type MapLayerContext = {
  INITIAL_MAP_ZOOM: number;
  api: BespottedApi;
  camera: RefObject<CameraRef | null>;
  composer: boolean;
  dark: boolean;
  demo: boolean;
  draftCoordinate: [number, number];
  feedSheetHeight: number;
  // The sheet's heights; the map state's (peek) is what the cards cover.
  feedStops: { peek: number };
  // Whether the card row holds a post, read when a pin is tapped.
  inFeedRow: (id: string) => boolean;
  feedSheetLevel: FeedSheetLevel;
  fullScreenOpen: boolean;
  handleMapLoadFailure: NonNullable<MapViewProps["onDidFailLoadingMap"]>;
  handleMapPress: (event: MapPressEvent) => Promise<void> | void;
  language: AppLanguage;
  refreshMapCities: () => void;
  prefetchCityPoints: (city: MapCity) => void;
  map: RefObject<MapRef | null>;
  mapZoomRef: MutableRefObject<number | null>;
  // Null until the quiet style is ready (useResolvedMapStyle).
  mapStyle: MapViewProps["mapStyle"] | null;
  // Changes with the style itself: the map starts over for each style.
  mapStyleKey: string;
  noteLocationInteraction: () => void;
  // Set by the shell when it has a list for a named place; the map fits the
  // place's posts either way.
  openSpotGroup: (group: MapGroup) => void;
  // Set by the shell to remember the country camera for Back.
  openCountryCity: (city: MapCity) => void;
  openSpotDetail: (spot: SpotWithMetrics) => void;
  placing: boolean;
  readOnlyGuest: boolean;
  requestFeedCard?: (id: string) => void;
  searchFullscreenOpen: boolean;
  searchedPlace: [number, number] | null;
  // The Map setting's style: its tone sets the look of labels and pins.
  selectedMapProvider: { dark: boolean; url: string };
  setCenter: (center: [number, number]) => void;
  setDraftCoordinateFromMap: (coordinate: [number, number]) => void;
  // A finger held on the map starts a new post there (useMapHold).
  startPlacingAt: (place: [number, number] | null) => void;
  // The map's own posts: the feed's and the ones it keeps or knows by point.
  mapSpotsWithMetrics: SpotWithMetrics[];
  // A post known only by its point opens once its card is in.
  withMapCard: (spot: SpotWithMetrics, open: (full: SpotWithMetrics) => void) => void;
  themeMode: AppThemeMode;
  topUiInset?: number;
  userPosition: [number, number] | null;
};

