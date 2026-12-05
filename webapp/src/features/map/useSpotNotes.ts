import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MaplibreMap } from "maplibre-gl";

import type { SpotWithMetrics } from "@shared/app/types";
import { levelStartZoom } from "@shared/features/map/mapLevels";
import {
  placeSpotPreviews,
  type SpotPreviewObstacle,
  type SpotPreviewViewport,
} from "@shared/features/map/spotPreviewPlacement";

import { HUB_PIN, SPOT_PIN } from "@shared/features/map/spotPin";
import { eventStartOf } from "@shared/features/spots/eventTime";

import type { GroupTransit } from "./groupTransitions";
import { shownFeatures } from "./levelFeatures";
import { CLUSTER_BODY_LAYER, SPOT_BODY_LAYERS, SPOT_SOURCE_ID } from "./mapLayers";
import { pinShift, type PinSpread } from "@shared/features/map/pinSpread";
import {
  NOTE_MAX_WIDTH,
  setSpotNoteLabel,
  spotNoteElement,
  spotNoteWidth,
  type SpotNoteContent,
} from "./spotNoteElement";
import type { HubObstacle } from "./usePlaceHubs";

// Where a note sits over its pin's head, at scale 1.
const NOTE_LIFT = SPOT_PIN.DISK + 7;
const NOTE_HEIGHT = 30;
const NOTE_STAGGER_MS = 60;
const MEETUP_SOON_MS = 24 * 60 * 60 * 1000;
// Notes only at the closest level, where a lone pin has room for one.
const NOTE_MIN_ZOOM = levelStartZoom("spots");

export type SpotNotesInsets = Omit<SpotPreviewViewport, "width" | "height">;

type SpotNotesOptions = {
  // Map coordinates of other markers (place hubs) that notes must not cover.
  avoid: HubObstacle[];
  describe: (spot: SpotWithMetrics) => SpotNoteContent;
  enabled: boolean;
  insets: SpotNotesInsets;
  onOpen: (spot: SpotWithMetrics) => void;
  // A note under the mouse, or null when the mouse leaves it.
  onHover?: (spot: SpotWithMetrics | null) => void;
  // After each placement, so a new note of the open post can hide.
  onPlaced: () => void;
  pinScale: number;
  selectedId: string | null;
  spots: SpotWithMetrics[];
  spread: PinSpread;
  // A pin moving while groups split or merge gets its note back once it lands.
  transit: GroupTransit;
  userPosition: [number, number] | null;
};

type NoteMarker = { key: string; marker: maplibregl.Marker; spot: SpotWithMetrics };

const meetupSoon = (spot: SpotWithMetrics, now: number) => {
  const at = eventStartOf(spot);
  return at !== null && at >= now - 60 * 60 * 1000 && at - now <= MEETUP_SOON_MS;
};

// Spot objects are rebuilt whenever metrics change (a new GPS fix), so notes
// are rebuilt only when what they show changes. The spoken label carries the
// post's age and distance, which change by themselves: it is set in place.
const contentKey = (content: SpotNoteContent) => content.title ?? "";

// At the closest level, lone spots (not inside a cluster) with a very short
// post and room get a light note above the pin with their text. The rest stay
// pins.
export function useSpotNotes(map: MaplibreMap | null, options: SpotNotesOptions) {
  const latest = useRef(options);
  latest.current = options;
  const refreshRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!map) return;
    const active = new Map<string, NoteMarker>();
    // The note under the mouse; a removed note gets no pointerleave.
    let noteUnderMouse: string | null = null;

    const holdsFocus = (id: string) =>
      !!active.get(id)?.marker.getElement().contains(document.activeElement);

    const remove = (id: string) => {
      if (noteUnderMouse === id) {
        noteUnderMouse = null;
        latest.current.onHover?.(null);
      }
      // Hand focus back to the map rather than letting it fall to the page.
      if (holdsFocus(id)) map.getCanvas().focus();
      active.get(id)?.marker.remove();
      active.delete(id);
    };

    const show = (spot: SpotWithMetrics, rank: number) => {
      const content = latest.current.describe(spot);
      const key = contentKey(content);
      const existing = active.get(spot.id);
      if (existing && (existing.key === key || holdsFocus(spot.id))) {
        existing.spot = spot;
        setSpotNoteLabel(existing.marker.getElement(), content.label);
        return existing;
      }
      if (existing) remove(spot.id);
      const element = spotNoteElement(spot.id, content, () => {
        const current = active.get(spot.id)?.spot;
        if (current) latest.current.onOpen(current);
      });
      element.style.setProperty("--note-delay", `${rank * NOTE_STAGGER_MS}ms`);
      element.addEventListener("focusout", () => scheduleRefresh());
      element.addEventListener("pointerenter", (event) => {
        const current = active.get(spot.id)?.spot;
        if (!current || event.pointerType !== "mouse") return;
        noteUnderMouse = spot.id;
        latest.current.onHover?.(current);
      });
      element.addEventListener("pointerleave", () => {
        if (noteUnderMouse !== spot.id) return;
        noteUnderMouse = null;
        latest.current.onHover?.(null);
      });
      const marker = new maplibregl.Marker({ element, anchor: "bottom" })
        .setLngLat([spot.longitude, spot.latitude])
        .addTo(map);
      const entry = { key, marker, spot };
      active.set(spot.id, entry);
      return entry;
    };

    const placedSpots = () => {
      const { avoid, describe, enabled, insets, pinScale, selectedId, spots, spread, transit, userPosition } = latest.current;
      if (!enabled || map.getZoom() < NOTE_MIN_ZOOM) return [];
      if (!SPOT_BODY_LAYERS.every((layer) => map.getLayer(layer))) return [];
      const byId = new Map(spots.map((spot) => [spot.id, spot]));
      const rendered = new Map<string, SpotWithMetrics>();
      const canvas = map.getCanvas();
      const screen: [[number, number], [number, number]] = [
        [0, 0],
        [canvas.clientWidth, canvas.clientHeight],
      ];
      for (const feature of shownFeatures(map.queryRenderedFeatures(screen, { layers: SPOT_BODY_LAYERS }))) {
        const spot = byId.get(String(feature.properties?.spotId ?? ""));
        if (spot && !transit.has(spot.id)) rendered.set(spot.id, spot);
      }
      const now = Date.now();
      const headUp = SPOT_PIN.MIDDLE * pinScale;
      const candidates = [...rendered.values()].map((spot) => {
        const point = map.project([spot.longitude, spot.latitude]);
        const [shiftX, shiftY] = pinShift(spread, spot.id, pinScale);
        const { title } = describe(spot);
        const width = title ? spotNoteWidth(title) : NOTE_MAX_WIDTH;
        return {
          id: spot.id,
          x: point.x + shiftX,
          y: point.y + shiftY - headUp,
          width,
          selected: spot.id === selectedId,
          meetupSoon: meetupSoon(spot, now),
          // spotNoteWidth caps at the widest note, so a capped one would be cut.
          noteless: !title || width >= NOTE_MAX_WIDTH,
        };
      });
      const hubMiddle = (HUB_PIN.GAP + HUB_PIN.SIZE / 2) * pinScale;
      const obstacles: SpotPreviewObstacle[] = shownFeatures(
        map.queryRenderedFeatures(screen, { layers: [CLUSTER_BODY_LAYER] }),
      ).flatMap((feature) => {
          if (feature.geometry.type !== "Point") return [];
          const point = map.project(feature.geometry.coordinates as [number, number]);
          return [{ x: point.x, y: point.y - hubMiddle, radius: (HUB_PIN.SIZE / 2) * pinScale }];
        });
      if (userPosition) obstacles.push({ ...map.project(userPosition), radius: 20 });
      for (const { coordinate, offsetX, offsetY, halfWidth, halfHeight } of avoid) {
        const point = map.project(coordinate);
        obstacles.push({ x: point.x + offsetX, y: point.y + offsetY, halfWidth, halfHeight });
      }
      const viewport = { width: canvas.clientWidth, height: canvas.clientHeight, ...insets };
      const size = {
        width: NOTE_MAX_WIDTH,
        height: NOTE_HEIGHT,
        lift: NOTE_LIFT * pinScale,
        dotRadius: SPOT_PIN.DISK * pinScale,
      };
      return placeSpotPreviews(candidates, viewport, size, obstacles).map((placement) => ({
        spot: rendered.get(placement.id) as SpotWithMetrics,
        shiftX: placement.shiftX,
      }));
    };

    const refresh = () => {
      // New cluster tiles arrive mid-zoom; keep notes hidden until it ends.
      if (map.isZooming()) return;
      map.getContainer().classList.remove("is-zooming");
      const wanted = placedSpots();
      const placedIds = new Set(wanted.map(({ spot }) => spot.id));
      const { enabled, pinScale, spots, spread } = latest.current;
      // A focused note may outlive placement, but not its spot, a disabled map
      // or a zoom below the note range.
      const canLinger = enabled && map.getZoom() >= NOTE_MIN_ZOOM;
      const current = new Map(spots.map((spot) => [spot.id, spot]));
      for (const [id, entry] of [...active]) {
        const spot = current.get(id);
        if (placedIds.has(id)) continue;
        if (canLinger && spot && holdsFocus(id)) entry.spot = spot;
        else remove(id);
      }
      const lift = -(SPOT_PIN.MIDDLE + NOTE_LIFT) * pinScale;
      wanted.forEach(({ spot, shiftX }, rank) => {
        const entry = show(spot, rank);
        const [spreadX, spreadY] = pinShift(spread, spot.id, pinScale);
        entry.marker.setOffset([shiftX + spreadX, lift + spreadY]);
        entry.marker.getElement().style.setProperty("--pointer-shift", `${-shiftX}px`);
      });
      latest.current.onPlaced();
    };
    refreshRef.current = refresh;

    let frame = 0;
    const scheduleRefresh = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refresh);
    };
    const onSourceData = (event: maplibregl.MapSourceDataEvent) => {
      if (event.sourceId === SPOT_SOURCE_ID && event.isSourceLoaded) scheduleRefresh();
    };
    const onZoomStart = () => map.getContainer().classList.add("is-zooming");

    map.on("idle", scheduleRefresh);
    map.on("moveend", scheduleRefresh);
    map.on("sourcedata", onSourceData);
    map.on("zoomstart", onZoomStart);
    // Mid-zoom a refresh waits for the zoom to end, but a note must not float
    // where its pin no longer is.
    const stopTransit = latest.current.transit.subscribe(() => {
      for (const id of [...active.keys()]) if (latest.current.transit.has(id)) remove(id);
      refresh();
    });
    return () => {
      stopTransit();
      cancelAnimationFrame(frame);
      map.off("idle", scheduleRefresh);
      map.off("moveend", scheduleRefresh);
      map.off("sourcedata", onSourceData);
      map.off("zoomstart", onZoomStart);
      for (const id of [...active.keys()]) remove(id);
      refreshRef.current = () => undefined;
    };
  }, [map]);

  const { avoid, enabled, pinScale, selectedId, spots, spread, insets, userPosition } = options;
  useEffect(() => {
    refreshRef.current();
  }, [avoid, enabled, pinScale, selectedId, spots, spread, userPosition, insets.top, insets.right, insets.bottom, insets.left]);
}
