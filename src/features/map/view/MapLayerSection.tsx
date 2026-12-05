import { Camera, type GeoJSONSource, Images, Map as MapView } from "@maplibre/maplibre-react-native";
import type { Feature } from "geojson";
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { StyleSheet, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";

import type { SpotWithMetrics } from "../../../app/types";
import { mediaUrlFor } from "../../../lib/media";
import { SPOT_COMPOSER_COPY } from "../../spots/spotComposerCopy";
import { countryCamera } from "../countryCamera";
import { countryView } from "../countryView";
import { PLACE_SOURCE } from "../tilePlaces";
import type { StartCamera } from "../startCamera";
import { mapTintColorForTheme } from "../mapTheme";
import type { MapPressEvent, MapPressMarkers } from "../spotDetail/useMapPress";
import type { MapCamera } from "../spotNotePlacement";
import type { MapLayerContext } from "./mapLayerContext";
import { FarCityNames } from "./FarCityNames";
import { MapPlacementMarkers } from "./MapPlacementMarkers";
import { useAnnotationHome } from "./useAnnotationHome";
import { UserLocationLayers } from "./UserLocationLayers";
import { PlaceHubLabels } from "./PlaceHubLabels";
import { SpotSource } from "./SpotSource";
import { GroupTransitLayers } from "./GroupTransitLayers";
import { useGroupTransit } from "./useGroupTransit";
import { usePlacingCircles } from "./usePlacingCircles";
import { SPOT_PIN_SPRITES, SPOT_PIN_SPRITES_LIGHT } from "./spotPinSprites";
import { useMapChrome } from "./useMapChrome";
import { MapCompass } from "./MapCompass";
import { MapSourcesButton } from "./MapSourcesButton";
import { useMapCompass } from "./useMapCompass";
import { useLocateArrowFeed } from "./useLocateArrowFeed";
import { viewCenterOf } from "./viewCenter";
import { useLevelPress } from "./useLevelPress";
import { pinPictureImages } from "./pinPictures";
import { markedPinId, usePinTap } from "./usePinTap";
import { viewBoxOf } from "./useMapLevel";
import { REGROUP_ON_LANDING } from "../mapLevels";
import { mapView, useMapRest } from "./mapViewStore";
import { highlightedCityGroup } from "./hubLabelPlacement";
import { tappedOverlay } from "./overlayHits";
import { NO_DEPTH, useStackedSource } from "./pinDepth";
import { useMapMarkerLevels } from "./useMapMarkerLevels";
import { mapPlaces } from "./mapPlacesStore";
import { mapHubs } from "../search/mapHubs";
import { TilePlaceProbe } from "./TilePlaceProbe";
import { useTilePlaces } from "./useTilePlaces";
import { useKeptTiles } from "../tiles/useKeptTiles";
import { useKeepStartCamera, useStartDecision } from "./useStartCamera";
import { useSpotOverlays } from "./useSpotOverlays";
import { pinOpacityOf, SPOT_HUB_LAYER, SPOT_PIN_LAYERS } from "./SpotMarkerLayers";
import { SPOT_HITBOX } from "./SpotSource";
import { MapHoldMarker } from "./MapHoldMarker";
import { useMapHold } from "./useMapHold";
import { useMotion } from "../../../ui/motion/motion";
import { breathingPins } from "../pinBreathPins";
import { usePinClock } from "../usePinClock";
import { useBreath } from "./BreathRing";
import { PinMotionMarkers } from "./PinMotionMarkers";
import { usePinsGoingOut } from "./usePinsGoingOut";
import { pinLanding } from "../pinLanding";
import { useFeedCardId } from "./useFeedCardMarks";
import { useShownMapCities } from "../feed/useMapCities";

// The map zooms in this far at most, as on the web.
const MAP_MAX_ZOOM = 18;
const NO_SPOTS: SpotWithMetrics[] = [];
// How far the zoom moves, or how long a pan goes on, before the level is
// checked again during a gesture.
const LEVEL_ZOOM_STEP = 0.02;
const LEVEL_PAN_MS = 120;

// Room over, beside and under Poland at the farthest zoom, past the status
// bar and the sheet (webapp mapHandle.ts PHONE_COUNTRY_INSETS).
const COUNTRY_INSETS = { top: 72, right: 84, bottom: 12, left: 12 } as const;

type MapViewProps = React.ComponentProps<typeof MapView>;
type RegionEvent = Parameters<NonNullable<MapViewProps["onRegionIsChanging"]>>[0];
type SourcePressEvent = Parameters<NonNullable<React.ComponentProps<typeof GeoJSONSource>["onPress"]>>[0];

// The map waits for its starting place (one storage read for a returning
// person), so it is in place from its first frame and never jumps after.
export function MapLayerSection({ ctx }: { ctx: MapLayerContext }) {
  const start = useStartDecision({ api: ctx.api, demo: ctx.demo, readOnlyGuest: ctx.readOnlyGuest });
  useKeepStartCamera(ctx.userPosition);
  useKeptTiles(ctx.selectedMapProvider.url, ctx.userPosition);
  useEffect(() => mapView.setHeld(ctx.placing || ctx.composer), [ctx.composer, ctx.placing]);
  useEffect(() => () => mapView.reset(), []);
  const { mapStyle, mapStyleKey } = ctx;
  return start && mapStyle ? <MapLayerView key={mapStyleKey} ctx={ctx} mapStyle={mapStyle} start={start} /> : null;
}

type MapLayerViewProps = {
  ctx: MapLayerContext;
  mapStyle: NonNullable<MapLayerContext["mapStyle"]>;
  start: StartCamera;
};

function MapLayerView({ ctx, mapStyle, start: decided }: MapLayerViewProps) {
  const { mapCities } = useShownMapCities();
  // A new style (theme, map setting, a failed load) starts the map over where
  // the person left it, not at the start camera.
  const [start] = useState<StartCamera & { bearing: number }>(() => {
    const current = mapView.getCamera();
    return current ? { ...decided, center: current.center, zoom: current.zoom, bearing: current.bearing } : { ...decided, bearing: 0 };
  });
  const {
    INITIAL_MAP_ZOOM,
    camera,
    fullScreenOpen,
    language,
    map,
    mapZoomRef,
    noteLocationInteraction,
    placing,
    searchFullscreenOpen,
    setCenter,
    themeMode,
    topUiInset,
  } = ctx;
  useEffect(() => {
    mapZoomRef.current = start.zoom;
  }, [mapZoomRef, start.zoom]);
  const mapTintColor = mapTintColorForTheme(themeMode, ctx.dark);
  const [mapSize, setMapSize] = useState<{ width: number; height: number } | null>(null);
  // MapLibre paints its own light loading colour for its first frames: the
  // style's background stands in for it, so a dark map never flashes light.
  const backdrop = typeof mapStyle === "string" ? null : mapStyle.layers.find((layer) => layer.type === "background")?.paint?.["background-color"];
  const [drawn, setDrawn] = useState(false);
  const framesDrawn = useRef(0);
  const covered = fullScreenOpen || searchFullscreenOpen;
  const { compass, controls, lightMap } = useMapChrome({
    covered,
    dark: ctx.dark,
    feedSheetHeight: ctx.feedSheetHeight,
    feedSheetLevel: ctx.feedSheetLevel,
    mapSize,
    mapStyle,
    placing,
    provider: ctx.selectedMapProvider,
    readOnlyGuest: ctx.readOnlyGuest,
    themeMode,
    topUiInset,
  });
  const { bearing: compassBearing, noteBearing, resetNorth } = useMapCompass(camera, start.bearing, noteLocationInteraction);
  // The offline style has no base map tiles to read places from.
  const hasPlaceTiles = typeof mapStyle === "string" || !!mapStyle.sources?.[PLACE_SOURCE];
  const tilePlaces = useTilePlaces(map, hasPlaceTiles, language);
  useEffect(() => mapPlaces.set(tilePlaces.loaded), [tilePlaces.loaded]);
  // The map zooms out until all of Poland fits and pans only around it. The
  // farthest view keeps Poland clear of the search and account buttons, the
  // cards, "+" and locate (the web's PHONE_COUNTRY_INSETS).
  const peek = ctx.feedStops.peek;
  const country = useMemo(() => {
    const insets = { top: (topUiInset ?? 0) + COUNTRY_INSETS.top, right: COUNTRY_INSETS.right, bottom: peek + COUNTRY_INSETS.bottom, left: COUNTRY_INSETS.left };
    const camera = mapSize ? countryCamera(mapSize.width, mapSize.height, insets) : null;
    if (!camera) return null;
    const [[west, south], [east, north]] = camera.maxBounds;
    return { minZoom: camera.minZoom, maxBounds: [west, south, east, north] as [number, number, number, number] };
  }, [mapSize, peek, topUiInset]);
  const { reduced } = useMotion();
  const goingOut = usePinsGoingOut(ctx.mapSpotsWithMetrics, reduced);
  const pinClock = usePinClock(goingOut.mapSpots);
  const levels = useMapMarkerLevels({
    api: ctx.api,
    mapCities,
    refreshMapCities: ctx.refreshMapCities,
    prefetchCityPoints: ctx.prefetchCityPoints,
    spots: goingOut.mapSpots,
    clock: pinClock,
    places: tilePlaces.known,
    size: mapSize,
    minZoom: country?.minZoom ?? null,
    startZoom: start.zoom,
    language,
  });
  // Search finds the places the map groups at this level (mapHubs).
  const { layout: shownLayout, level: shownLevel } = levels;
  useEffect(() => mapHubs.set(shownLevel, shownLayout), [shownLayout, shownLevel]);
  const { openSpotDetail, withMapCard } = ctx;
  // The marked pin follows the card in a later, interruptible render, as the
  // rest of the map does.
  const feedCardId = useDeferredValue(useFeedCardId());
  const openMapSpot = useCallback((spot: SpotWithMetrics) => withMapCard(spot, openSpotDetail), [openSpotDetail, withMapCard]);
  const { press: pressPin, select: selectPin } = usePinTap({
    inFeedRow: ctx.inFeedRow,
    feedCardId,
    feedSheetLevel: ctx.feedSheetLevel,
    openSpotDetail: openMapSpot,
    requestFeedCard: ctx.requestFeedCard,
  });
  const { pressFeature, pressGroup } = useLevelPress({
    camera,
    layouts: levels.layouts,
    level: levels.level,
    size: mapSize,
    zoom: () => mapZoomRef.current ?? INITIAL_MAP_ZOOM,
    openSpot: pressPin,
    selectSpot: selectPin,
    openGroup: ctx.openSpotGroup,
    openCity: ctx.openCountryCity,
    onCameraMoveByTap: (feedFollows) => {
      noteLocationInteraction();
      if (feedFollows) mapView.followNextMove();
    },
  });
  const groupedIds = useMemo(() => new Set(levels.layout?.groupOf.keys() ?? []), [levels.layout]);
  const markers = useMemo<MapPressMarkers>(
    () => ({
      press: (feature: Feature) => pressFeature(feature),
      pressNear: (feature: Feature) => pressFeature(feature, true),
      selectSpot: selectPin,
      hiddenSpotIds: groupedIds,
    }),
    [groupedIds, pressFeature, selectPin],
  );
  const highlightedCity = useSyncExternalStore(countryView.subscribe, () => countryView.get().highlighted);
  const highlightedGroupId = useMemo(() => {
    if (levels.level !== "country" || !highlightedCity) return null;
    const city = mapCities?.cities.find((each) => each.name === highlightedCity);
    return highlightedCityGroup(levels.layout?.groups, city);
  }, [mapCities, highlightedCity, levels.layout, levels.level]);
  const namedGroups = useMemo(() => levels.layout?.groups.filter((group) => group.place) ?? [], [levels.layout]);
  const placingCircles = usePlacingCircles({ api: ctx.api, coordinate: ctx.draftCoordinate, placing });
  const annotationHome = useAnnotationHome(placing || !!ctx.searchedPlace);
  const { namedByCircle } = placingCircles;
  const labelGroups = useMemo(
    () => (namedByCircle.size ? namedGroups.filter((group) => !namedByCircle.has(group.id)) : namedGroups),
    [namedByCircle, namedGroups],
  );
  // Called on every camera frame: the level is checked again only when the
  // zoom moved or a pan has gone on for a while, never for each frame.
  const lastCheck = useRef({ zoom: Number.NaN, at: 0 });
  const liveCamera = useRef<MapCamera | null>({ center: start.center, zoom: start.zoom, bearing: start.bearing });
  const noteLocateCamera = useLocateArrowFeed({
    hiddenBottom: ctx.feedSheetHeight,
    initialCamera: { center: start.center, zoom: start.zoom, bearing: start.bearing },
    position: ctx.userPosition,
    size: mapSize,
  });
  const followCamera = (event: RegionEvent, settled = false) => {
    const { zoom, bearing, bounds: box } = event.nativeEvent;
    noteBearing(bearing);
    liveCamera.current = { center: viewCenterOf(box, event.nativeEvent.center as [number, number]), zoom, bearing };
    noteLocateCamera(liveCamera.current);
    if (Number.isFinite(zoom)) mapZoomRef.current = zoom;
    if (!settled && REGROUP_ON_LANDING && !mapView.isUserMoving()) return;
    const now = Date.now();
    const last = lastCheck.current;
    if (!settled && Math.abs(zoom - last.zoom) < LEVEL_ZOOM_STEP && now - last.at < LEVEL_PAN_MS) return;
    lastCheck.current = { zoom, at: now };
    levels.onCamera({ zoom, box: viewBoxOf(box) });
  };
  // Running meetups breathe; none with reduced motion. The clock is the
  // reason to read the time again.
  const breathing = useMemo(
    () => (reduced || !levels.layout ? NO_SPOTS : breathingPins(levels.layout.pins, Date.now())),
    [levels.layout, pinClock, reduced],
  );
  const breath = useBreath(breathing.length > 0);
  const showText = typeof mapStyle === "string" || !!mapStyle?.glyphs;
  const spotMarkers = useSpotOverlays({
    clock: pinClock,
    isGoingOut: goingOut.isGoingOut,
    covered,
    feedSheetHeight: ctx.feedSheetHeight,
    grouped: groupedIds,
    initialCamera: { center: start.center, zoom: start.zoom, bearing: start.bearing },
    language,
    level: levels.level,
    map,
    markedSpotId: markedPinId(feedCardId, ctx.feedSheetLevel),
    onPressNote: pressPin,
    placing,
    showText,
    size: mapSize,
    spots: goingOut.overlaySpots,
    topUiInset,
    userPosition: ctx.userPosition,
  });
  const rest = useMapRest();
  const pinSource = useStackedSource(levels.source, spotMarkers.hiddenSpotIds, rest, mapSize);
  const pinDepth = pinSource.depths.get(levels.level) ?? NO_DEPTH;
  const groupTransit = useGroupTransit({
    level: levels.level,
    layouts: levels.layouts,
    data: pinSource.data,
    camera: liveCamera,
    size: mapSize,
    overlaid: spotMarkers.hiddenSpotIds,
    placing,
    dimmed: !!spotMarkers.openPin,
  });
  const transitSpotIds = groupTransit.hiddenSpotIds;
  // The pin of a post just published is not drawn by the map until it has
  // landed (usePinLanding).
  const landingId = useSyncExternalStore(pinLanding.subscribe, pinLanding.held);
  const hiddenSpotIds = useMemo(() => {
    const extra = landingId ? [...transitSpotIds, landingId] : transitSpotIds;
    return extra.length ? [...spotMarkers.hiddenSpotIds, ...extra] : spotMarkers.hiddenSpotIds;
  }, [landingId, spotMarkers.hiddenSpotIds, transitSpotIds]);
  const pinIds = useMemo(() => new Set(levels.layout?.pins.map((spot) => spot.id)), [levels.layout]);
  const awayIds = useMemo(() => new Set(hiddenSpotIds), [hiddenSpotIds]);
  const pictures = useMemo(() => pinPictureImages(ctx.mapSpotsWithMetrics, mediaUrlFor), [ctx.mapSpotsWithMetrics]);
  const overlayFree = useRef({ namedGroups, spotMarkers, rest, mapSize });
  overlayFree.current = { namedGroups, spotMarkers, rest, mapSize };
  const mapHold = useMapHold({
    enabled: !placing && !ctx.composer && !ctx.readOnlyGuest && !covered,
    placing,
    freeAt: async (point) => {
      const { namedGroups: groups, spotMarkers: overlays, rest: camera, mapSize: size } = overlayFree.current;
      const overlay = tappedOverlay({ point, markerId: undefined, groups, notes: overlays.notes, offsets: overlays.offsets, openPin: overlays.openPin, camera, size });
      if (overlay || !map.current) return !overlay;
      const [x, y] = point;
      const reach = SPOT_HITBOX.top;
      const features = await map.current.queryRenderedFeatures(
        [
          [x - reach, y - reach],
          [x + reach, y + reach],
        ],
        { layers: [...SPOT_PIN_LAYERS, SPOT_HUB_LAYER] },
      );
      return features.length === 0;
    },
    unproject: async (point) => (await map.current?.unproject(point)) ?? null,
    onHold: ctx.startPlacingAt,
  });
  const pressMap = (event: MapPressEvent) => {
    if (mapHold.justHeld()) return;
    const { nativeEvent } = event;
    // Place names, notes and the grown pin take no touch: a tap on one is
    // found here first. The map's point is in dp, as every view over it.
    const hit =
      placing || covered
        ? null
        : tappedOverlay({
            point: nativeEvent.point,
            markerId: nativeEvent.id,
            groups: namedGroups,
            notes: spotMarkers.notes,
            offsets: spotMarkers.offsets,
            openPin: spotMarkers.openPin,
            camera: rest,
            size: mapSize,
          });
    if (hit?.group) return pressGroup(hit.group);
    const spot = hit?.openPin ?? hit?.note;
    if (spot) return pressPin(spot);
    return ctx.handleMapPress({ nativeEvent, markers });
  };
  const coveredRef = useRef(covered);
  coveredRef.current = covered;
  const pressSpotSource = useCallback(
    (event: SourcePressEvent) => {
      if (coveredRef.current) return;
      event.stopPropagation?.();
      pressFeature(event.nativeEvent.features?.[0]);
    },
    [pressFeature],
  );
  // A copy of a marker from before the switch acts on nothing: the tap goes on
  // to the map as one beside the markers.
  const pressTransitSource = useCallback(
    (event: SourcePressEvent) => {
      if (coveredRef.current) return;
      if (event.nativeEvent.features?.some((feature) => pressFeature(feature))) event.stopPropagation?.();
    },
    [pressFeature],
  );
  return (
    <>
      <GestureDetector gesture={mapHold.gesture}>
        <View collapsable={false} style={[StyleSheet.absoluteFill, typeof backdrop === "string" && { backgroundColor: backdrop }]}>
          <MapView
            ref={map}
            style={[StyleSheet.absoluteFill, annotationHome, typeof backdrop === "string" && !drawn && styles.hidden]}
            pointerEvents={covered ? "none" : "auto"}
            mapStyle={mapStyle}
            androidView="texture"
            attribution={false}
            logo
            compass={false}
            touchPitch={false}
            touchRotate={true}
            onLayout={(event) => {
              const { width, height } = event.nativeEvent.layout;
              setMapSize({ width, height });
            }}
            onRegionWillChange={(event) => {
              if (event.nativeEvent.userInteraction) noteLocationInteraction();
              mapView.moveStarted(event.nativeEvent.userInteraction);
              spotMarkers.onCameraMoving();
            }}
            onRegionIsChanging={followCamera}
            onRegionDidChange={(event) => {
              if (event.nativeEvent.userInteraction) noteLocationInteraction();
              followCamera(event, true);
              const { zoom, bearing, pitch, bounds: box } = event.nativeEvent;
              const center = viewCenterOf(box, event.nativeEvent.center as [number, number]);
              mapView.settled({ center, zoom, bearing, pitch, bounds: box }, event.nativeEvent.userInteraction);
              setCenter(center);
              spotMarkers.onCameraSettled({ center, zoom, bearing });
            }}
            onPress={pressMap}
            onDidFailLoadingMap={ctx.handleMapLoadFailure}
            onDidFinishRenderingFrame={drawn ? undefined : () => (framesDrawn.current += 1) >= LOADING_FRAMES && setDrawn(true)}
          >
            <Camera
              ref={camera}
              initialViewState={{ center: start.center, zoom: start.zoom, bearing: start.bearing }}
              minZoom={country?.minZoom}
              maxZoom={MAP_MAX_ZOOM}
              maxBounds={country?.maxBounds}
            />
            <UserLocationLayers position={ctx.userPosition} />
            <MapPlacementMarkers
              circles={placingCircles}
              draftCoordinate={ctx.draftCoordinate}
              draftLabel={SPOT_COMPOSER_COPY[language].markerMoveLabel}
              lightMap={lightMap}
              noteLocationInteraction={noteLocationInteraction}
              onDraftCrossed={ctx.setDraftCoordinateFromMap}
              onDraftDropped={(next) => {
                ctx.setDraftCoordinateFromMap(next);
                setCenter(next);
              }}
              placing={placing}
              searchedPlace={ctx.searchedPlace}
            />
            {hasPlaceTiles ? <TilePlaceProbe /> : null}
            <FarCityNames cities={levels.level === "country" ? mapCities : null} baseStyle={mapStyle} />
            <Images images={lightMap ? SPOT_PIN_SPRITES_LIGHT : SPOT_PIN_SPRITES} />
            <Images images={pictures} />
            <SpotSource
              data={pinSource.data}
              onPress={pressSpotSource}
              dimmed={!!spotMarkers.openPin}
              highlightedGroupId={highlightedGroupId}
              depth={pinDepth}
              hiddenSpotIds={hiddenSpotIds}
              hiddenGroupIds={groupTransit.hiddenGroupIds}
              level={levels.level}
              placing={placing}
              showText={showText}
            />
            <GroupTransitLayers
              transit={groupTransit.transit}
              onPress={pressTransitSource}
              showText={showText}
            />
            {covered ? null : (
              <PlaceHubLabels
                camera={rest}
                controls={controls}
                size={mapSize}
                groups={labelGroups}
                language={language}
                light={lightMap}
                onPress={pressGroup}
                placing={placing}
              />
            )}
            <PinMotionMarkers
              away={awayIds}
              breath={breath}
              breathing={breathing}
              goingOut={goingOut}
              language={language}
              letters={pinDepth.letters}
              pinOpacity={pinOpacityOf(placing, !!spotMarkers.openPin)}
              pins={pinIds}
              spread={levels.spread}
            />
            {spotMarkers.overlays}
          </MapView>
        </View>
      </GestureDetector>
      <MapHoldMarker values={mapHold.values} />
      {mapTintColor ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: mapTintColor }]} />
      ) : null}
      {hasPlaceTiles ? <MapSourcesButton language={language} lightMap={lightMap} topInset={topUiInset ?? 0} /> : null}
      {covered ? null : (
        <MapCompass bearing={compassBearing} language={language} place={compass} topInset={topUiInset ?? 0} onPress={resetNorth} />
      )}
    </>
  );
}

const LOADING_FRAMES = 3;
const styles = StyleSheet.create({ hidden: { opacity: 0 } });
