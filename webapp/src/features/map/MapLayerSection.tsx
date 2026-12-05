import { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { Ref } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MaplibreMap } from "maplibre-gl";

import { levelForZoom, type MapLevel } from "@shared/features/map/mapLevels";
import { mapTintColorForTheme } from "@shared/features/map/mapTheme";
import { SPOT_COMPOSER_COPY } from "@shared/features/spots/spotComposerCopy";

import { INITIAL_MAP_ZOOM } from "../../lib/config";
import { takeBootMap } from "./mapBoot";
import { createMapHandle, type MapHandle } from "./mapHandle";
import { labelMapControls } from "./mapControlLabels";
import type { MapCtx } from "./controller/useTrustPanelsWeb";
import type { MapFeature } from "./controller/useSpotActionsController";
import { draftPlaceAt } from "./controller/useDraftHubPlace";
import { CLUSTER_BODY_LAYER, SPOT_BODY_LAYERS, applyPlacingOpacity, applyPinScale, ensureSpotLayers } from "./mapLayers";
import { shownFeatures, showSpotLevel } from "./levelFeatures";
import { feedAreaFromBounds, type FeedArea } from "@shared/features/map/feed/feedArea";
import { fitSpotGroup, groupTap, spotGroupOf, zoomIntoGroup } from "./spotGroupCamera";
import { describeSpotNote } from "./spotNoteElement";
import { watchPinImages } from "./spotPinImages";
import { pinElement } from "./mapPinElement";
import { useDraftPin } from "./useDraftPin";
import { useMapHold } from "./useMapHold";
import { useGhostSpotPin } from "./useGhostSpotPin";
import { useGroupTransitions } from "./useGroupTransitions";
import { useMapLayout } from "./useMapLayout";
import { useMeetupBreath } from "./useMeetupBreath";
import { useLivePins } from "@shared/features/map/pinExpiry";
import { useOpenSpotMarker } from "./useOpenSpotMarker";
import { usePlaceHubs } from "./usePlaceHubs";
import { loadTilesAhead } from "./tilePrefetch";
import { useTilePlaces } from "./useTilePlaces";
import { userMoves } from "./userMove";
import { closePanels } from "../shell/NavRail";
import { HubMapSection } from "./HubMapSection";
import { useSpotHoverStore } from "./spotHover";
import { useSpotMapHover } from "./useSpotMapHover";
import { useSpotNotes } from "./useSpotNotes";
import { useBasemapCityNames } from "./useBasemapCityNames";
import { useCountryLevel } from "./useCountryLevel";
import { useStartCamera } from "./useStartCamera";
import { isCenteredOn } from "./mapCentered";
import { useLocateArrowTracking } from "./useLocateArrow";
import type { MapCamera } from "@shared/features/map/navigation/phoneState";

export type MapControls = {
  flyTo: (options: {
    center: [number, number];
    zoom?: number;
    duration?: number;
    offset?: [number, number];
    easing?: (t: number) => number;
    // A fly arcs out and back in; the default eases straight there.
    fly?: boolean;
  }) => void;
  getZoom: () => number;
  getCenter: () => [number, number] | null;
  // The whole camera, to put back exactly where the person left the map.
  getCamera: () => MapCamera | null;
  jumpTo: (camera: MapCamera) => void;
  isMoving: () => boolean;
  // Calls back each time the map comes to rest; returns the unsubscribe.
  onMoveEnd: (callback: () => void) => () => void;
  getVisibleArea: () => FeedArea | null;
  // Lists a group's posts in the feed panel and zooms in on them.
  openGroup: (groupId: string) => void;
  queryFeaturesNear: (point: [number, number], radius: number) => MapFeature[];
  // Sizes the map to its container and draws it in the same frame.
  resize: () => void;
  // Where the camera is likely to go next: the map gets those tiles ready.
  loadTilesAhead: (cameras: { center: [number, number]; zoom: number; offset: [number, number] }[]) => void;
};

// Bottom edge of the controls floating over the top of the map (shell.css), so
// notes never slide under them: the search pill and category chips
// on wide screens, the search and account buttons on a phone.
const MAP_TOP_OVERLAY_PX = 120;
const MAP_TOP_OVERLAY_PHONE_PX = 64;
const PIN_SCALE = { wide: 0.92, narrow: 0.8 };
// Long enough to join a pan with the zoom that follows it.
const FEED_AREA_DELAY_MS = 350;
const SPOT_TAP_LAYERS = [...SPOT_BODY_LAYERS, CLUSTER_BODY_LAYER];
type MapInitFailure = "webgl" | "init";

const isWebglFailure = (error: unknown) => {
  if (error instanceof Error && /webgl/i.test(error.message)) return true;
  try {
    return !document.createElement("canvas").getContext("webgl2");
  } catch {
    return true;
  }
};

// Asking for layers the style does not have yet (a style still loading or
// being swapped) fires a map error, which would be taken for a failed style.
const spotFeaturesAt = (map: MaplibreMap, at: maplibregl.PointLike | [maplibregl.PointLike, maplibregl.PointLike]) =>
  SPOT_TAP_LAYERS.every((layer) => map.getLayer(layer))
    ? shownFeatures(map.queryRenderedFeatures(at, { layers: SPOT_TAP_LAYERS }))
    : [];

export function MapLayerSection({ ctx, controlsRef }: { ctx: MapCtx; controlsRef: Ref<MapControls> }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MaplibreMap | null>(null);
  const handleRef = useRef<MapHandle | null>(null);
  const [mapInstance, setMapInstance] = useState<MaplibreMap | null>(null);
  const [mapFailed, setMapFailed] = useState<MapInitFailure | null>(null);
  const pinScale = ctx.wide ? PIN_SCALE.wide : PIN_SCALE.narrow;
  const tilePlaces = useTilePlaces(mapInstance, !mapFailed, ctx.language);
  // A level switch shows the other level's pins and hub markers in one frame.
  const switchLevel = (next: MapLevel) => {
    const map = mapRef.current;
    if (map && styleReady.current) showSpotLevel(map, latest.current.data, next);
    showHubLevel(next);
    groupTransitions.switchLevel(next);
  };
  const livePins = useLivePins(ctx.mapSpotsWithMetrics);
  const { level, levelNow, layouts, layout, pinIds, groupedIds, levels, spread, data, calm } = useMapLayout(mapInstance, {
    spots: livePins,
    tilePlaces,
    overrides: ctx.placeHubOverrides,
    cities: ctx.mapCities,
    ready: ctx.mapPostsReady && ctx.placeHubOverridesReady && !ctx.locationPending,
    onLevel: switchLevel,
  });
  const groupTransitions = useGroupTransitions(mapInstance, { levels, data, pinScale, placing: ctx.placing, calm });
  const latest = useRef({ data, ctx, groupedIds, layout, layouts, level, pinScale });
  latest.current = { data, ctx, groupedIds, layout, layouts, level, pinScale };
  // A named hub lists its posts in the feed panel; any other square zooms in.
  const openGroup = (groupId: string) => {
    const { ctx: current, layout: shown, layouts: all } = latest.current;
    const group = shown.groups.find((item) => item.id === groupId);
    if (current.placing || !group || !mapRef.current) return;
    const tap = groupTap(group, shown.level, all);
    if (tap.kind === "city") return country.openCity(group);
    if (tap.kind === "zoom") return void ((current.feedFollowsNextMoveRef.current = true), zoomIntoGroup(mapRef.current, group, tap.minZoom));
    current.openSpotGroup(spotGroupOf(group));
    fitSpotGroup(mapRef.current, group, shown.level, all);
  };
  const country = useCountryLevel(mapInstance, level, ctx);
  useBasemapCityNames(mapInstance, level === "country", ctx.mapCities);
  useStartCamera(mapInstance, ctx);
  // Hubs stay on the map while placing a post, as context. CSS makes them
  // click-through there.
  const { hubObstacles, showLevel: showHubLevel, spotDataApplied } = usePlaceHubs(mapInstance, {
    layouts,
    level,
    language: ctx.language,
    onOpen: (hub) => openGroup(hub.id),
    onPlacesChange: ctx.setMapPlaceHubs,
    pinScale,
    tilePlaces,
  });
  const tint = mapTintColorForTheme(ctx.themeMode, ctx.dark);
  // isStyleLoaded() stays false while tiles load, so spot updates would be
  // dropped; track the style itself instead.
  const styleReady = useRef(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    // The map usually started at boot, under the splash; move it in here.
    let handle = takeBootMap();
    if (handle) {
      handle.container.classList.remove("map-host-boot");
      container.appendChild(handle.container);
      handle.map.resize();
    } else {
      try {
        handle = createMapHandle(container, latest.current.ctx.language);
      } catch (error) {
        // No WebGL2 (old GPU, blocked drivers): keep the feed and sheets usable.
        console.error("Failed to initialize map:", error);
        setMapFailed(isWebglFailure(error) ? "webgl" : "init");
        return;
      }
    }
    const { map, failStyle, remove } = handle;
    const showUnavailable = () => latest.current.ctx.setSnack(latest.current.ctx.t.mapUnavailable);
    handle.onStyleChange = () => {
      styleReady.current = false;
    };
    handle.onUnavailable = showUnavailable;
    if (handle.styleUnavailable()) showUnavailable();
    handleRef.current = handle;
    mapRef.current = map;
    setMapInstance(map);
    watchPinImages(map);
    map.addControl(new maplibregl.NavigationControl({ showZoom: true }), "top-right");
    const onStyleLoad = () => {
      styleReady.current = true;
      const { data: spots, ctx: current, level: shown, pinScale: scale } = latest.current;
      ensureSpotLayers(map, spots, current.placing, scale);
      showSpotLevel(map, spots, shown);
    };
    map.on("style.load", onStyleLoad);
    if (handle.styleLoaded()) onStyleLoad();
    map.on("error", (event) => {
      if (!styleReady.current && !(event as { sourceId?: string }).sourceId) failStyle();
    });
    map.on("dragstart", () => latest.current.ctx.setLocationCentered(false));
    // Inertia and programmatic moves share events, so remember who started it.
    const moves = userMoves(map);
    // The feed follows the map once it rests, so a string of pans is one load.
    let feedAreaTimer = 0;
    map.on("moveend", () => {
      // Past the country zoom the feed follows, even while a city's square waits.
      const follows = latest.current.ctx.feedFollowsNextMoveRef;
      if ((moves.byUser() || follows.current) && levelForZoom(map.getZoom(), null) !== "country") {
        follows.current = false;
        latest.current.ctx.previewFeedArea();
        window.clearTimeout(feedAreaTimer);
        feedAreaTimer = window.setTimeout(() => {
          const { placing, composer, showFeedArea } = latest.current.ctx;
          if (!placing && !composer && !map.isMoving()) showFeedArea();
        }, FEED_AREA_DELAY_MS);
      }
      const next = map.getCenter();
      latest.current.ctx.setCenter([next.lng, next.lat]);
      latest.current.ctx.setLocationCentered(isCenteredOn(map, latest.current.ctx.userPosition));
    });
    // maplibre-gl 6.16 can go idle after a jump or zoom with the labels of the
    // freshly loaded tiles still unplaced; one more frame places them.
    let labelsSettled = false;
    map.on("movestart", () => {
      if (moves.byUser()) latest.current.ctx.noteLocationInteraction();
      if (moves.byUser()) window.clearTimeout(feedAreaTimer);
      labelsSettled = false;
    });
    map.on("idle", () => {
      if (labelsSettled) return;
      labelsSettled = true;
      map.triggerRepaint();
    });
    map.on("click", (event) => {
      // A tap on the draft pin without a drag reaches the map too; it must not move the pin.
      const target = event.originalEvent.target;
      if (target instanceof Element && target.closest(".draft-pin")) return;
      if (mapHold.justHeld()) return;
      const features = spotFeaturesAt(map, event.point)
        .map((feature) => ({ properties: feature.properties, geometry: feature.geometry as MapFeature["geometry"] }));
      latest.current.ctx.handleMapPress({
        features,
        hiddenSpotIds: latest.current.groupedIds,
        lngLat: [event.lngLat.lng, event.lngLat.lat],
        point: [event.point.x, event.point.y],
      });
    });
    // The other levels' features are in the same layers, only hidden.
    map.on("mousemove", (event) => {
      const over = spotFeaturesAt(map, event.point);
      // A square without a name zooms in (openGroup): no pointer for it.
      map.getCanvas().style.cursor = !over.length || latest.current.ctx.placing ? "" : over[0].properties?.kind === "group" ? "zoom-in" : "pointer";
    });
    return () => {
      window.clearTimeout(feedAreaTimer);
      remove();
      mapRef.current = null;
      handleRef.current = null;
      setMapInstance(null);
    };
  }, []);

  const previewInsets = useMemo(
    () =>
      ctx.wide
        ? { top: MAP_TOP_OVERLAY_PX, right: 8, bottom: 80, left: 8 }
        : { top: MAP_TOP_OVERLAY_PHONE_PX, right: 8, bottom: ctx.feedHeight + 8, left: 8 },
    [ctx.feedHeight, ctx.wide],
  );
  useLocateArrowTracking(mapInstance, ctx.userPosition, ctx.wide ? 0 : ctx.feedHeight);
  const hover = useSpotHoverStore();
  const markersEnabled =
    !ctx.placing && !mapFailed && (ctx.wide || !ctx.fullScreenOpen);
  useSpotMapHover(mapInstance, hover, !ctx.placing && !mapFailed);
  const { refreshCovered } = useOpenSpotMarker(mapInstance, {
    enabled: markersEnabled,
    hover,
    pinIds,
    pinScale,
    selected: ctx.selected,
    spots: ctx.mapSpotsWithMetrics,
    spread,
    transit: groupTransitions.transit,
  });
  useGhostSpotPin(mapInstance, {
    spot: ctx.editingSpot ?? (ctx.composer || ctx.placing ? null : ctx.selected),
    spots: livePins,
    pinScale,
  });
  useMeetupBreath(mapInstance, {
    enabled: markersEnabled,
    onPlaced: refreshCovered,
    pins: layout.pins,
    pinScale,
    spread,
    transit: groupTransitions.transit,
  });
  useSpotNotes(mapInstance, {
    avoid: hubObstacles,
    describe: (spot) => describeSpotNote(spot, ctx),
    enabled: markersEnabled,
    insets: previewInsets,
    onOpen: ctx.pressSpot,
    onPlaced: refreshCovered,
    onHover: (spot) => {
      if (spot) hover?.set({ id: spot.id, source: "map", coordinate: [spot.longitude, spot.latitude] });
      else if (hover?.get()?.source === "map") hover.set(null);
    },
    pinScale,
    selectedId: ctx.selected?.id ?? null,
    spots: layout.pins,
    spread,
    transit: groupTransitions.transit,
    userPosition: ctx.userPosition,
  });

  useEffect(() => {
    handleRef.current?.selectStyle({
      provider: ctx.selectedMapProvider,
      tone: ctx.mapThemeTone,
      language: ctx.language,
    });
  }, [mapInstance, ctx.selectedMapProvider, ctx.mapThemeTone, ctx.language]);

  useEffect(() => {
    if (mapInstance) labelMapControls(mapInstance.getContainer(), ctx.language);
  }, [mapInstance, ctx.language]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady.current) return;
    ensureSpotLayers(map, data, ctx.placing, pinScale);
    showSpotLevel(map, data, levelNow.current);
    spotDataApplied();
  }, [data]);

  useEffect(() => {
    const map = mapRef.current;
    if (map && styleReady.current) applyPlacingOpacity(map, ctx.placing);
  }, [ctx.placing]);

  useEffect(() => {
    const map = mapRef.current;
    if (map && styleReady.current) applyPinScale(map, pinScale);
  }, [pinScale]);

  useEffect(() => {
    const map = mapRef.current;
    if (map) ctx.setLocationCentered(isCenteredOn(map, ctx.userPosition));
  }, [ctx.userPosition]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ctx.userPosition) return;
    const dot = document.createElement("div");
    dot.className = "user-location-dot";
    const marker = new maplibregl.Marker({ element: dot }).setLngLat(ctx.userPosition).addTo(map);
    return () => {
      marker.remove();
    };
  }, [ctx.userPosition]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ctx.searchedPlace || ctx.placing || ctx.composer) return;
    const marker = new maplibregl.Marker({ element: pinElement("search-pin"), anchor: "bottom" })
      .setLngLat(ctx.searchedPlace)
      .addTo(map);
    return () => {
      marker.remove();
    };
  }, [ctx.composer, ctx.placing, ctx.searchedPlace]);

  // The add button's rule: a guest cannot post, and nothing covers the map.
  const mapHold = useMapHold(mapInstance, {
    enabled: !ctx.placing && !ctx.composer && !ctx.readOnlyGuest && !mapFailed && (ctx.wide || !ctx.fullScreenOpen),
    placing: ctx.placing,
    freeAt: (point) => !mapRef.current || !spotFeaturesAt(mapRef.current, point).length,
    onHold: (place) => {
      if (ctx.wide) closePanels(ctx);
      ctx.startPlacingAt(place);
    },
  });
  useDraftPin(mapInstance, {
    placing: ctx.placing,
    label: SPOT_COMPOSER_COPY[ctx.language].markerMoveLabel,
    coordinate: ctx.draftCoordinate,
    placeKeyAt: (point) => draftPlaceAt(point, ctx.mapPlaceHubs, ctx.placeHubOverrides)?.id ?? null,
    onCrossPlace: ctx.setDraftCoordinateFromMap,
    onDrop: (point) => {
      ctx.setDraftCoordinateFromMap(point);
      ctx.setCenter(point);
    },
  });

  useImperativeHandle(controlsRef, () => ({
    flyTo: ({ center, zoom, duration, offset, easing, fly }) => {
      const map = mapRef.current;
      if (!map) return;
      const options = {
        center,
        zoom: zoom ?? map.getZoom(),
        duration: duration ?? 500,
        // maplibre reads the offset whenever the key is present, so an
        // undefined one throws and the map never moves.
        ...(offset ? { offset } : {}),
        ...(easing ? { easing } : {}),
      };
      if (fly) map.flyTo(options);
      else map.easeTo(options);
    },
    getZoom: () => mapRef.current?.getZoom() ?? INITIAL_MAP_ZOOM,
    getCenter: () => mapRef.current?.getCenter().toArray() ?? null,
    getCamera: () => {
      const map = mapRef.current;
      if (!map) return null;
      return { center: map.getCenter().toArray(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
    },
    jumpTo: (camera) => mapRef.current?.jumpTo(camera),
    isMoving: () => !!mapRef.current?.isMoving(),
    onMoveEnd: (callback) => {
      const map = mapRef.current;
      if (!map) return () => undefined;
      map.on("moveend", callback);
      return () => map.off("moveend", callback);
    },
    getVisibleArea: () => {
      const bounds = mapRef.current?.getBounds();
      return bounds
        ? feedAreaFromBounds({
            west: bounds.getWest(),
            south: bounds.getSouth(),
            east: bounds.getEast(),
            north: bounds.getNorth(),
          })
        : null;
    },
    openGroup,
    queryFeaturesNear: ([x, y], radius) => {
      const map = mapRef.current;
      if (!map) return [];
      const box: [[number, number], [number, number]] = [
        [x - radius, y - radius],
        [x + radius, y + radius],
      ];
      return spotFeaturesAt(map, box).map((feature) => ({
        properties: feature.properties,
        geometry: feature.geometry as MapFeature["geometry"],
      }));
    },
    resize: () => {
      mapRef.current?.resize().redraw();
    },
    loadTilesAhead: (cameras) => {
      if (mapRef.current) loadTilesAhead(mapRef.current, cameras);
    },
  }));

  return (
    <div className="map-layer-section">
      <div ref={containerRef} className="map-view" />
      <HubMapSection ctx={ctx} map={mapInstance} />
      {mapFailed ? (
        <div className="map-unavailable md-body-large" role="status">
          {mapFailed === "webgl" ? ctx.t.mapWebglUnavailable : ctx.t.mapInitFailed}
        </div>
      ) : null}
      {tint ? <div className="map-tint" style={{ background: tint }} /> : null}
    </div>
  );
}
