import { useEffect, useMemo, useRef } from "react";
import type { MapMouseEvent } from "maplibre-gl";

import type { PlaceHubOverride } from "@shared/features/map/placeHubs";

import { COPY } from "../copy";
import { usePanelTheme } from "../shell/usePanelTheme";
import { Button } from "../ui/Button";
import type { HubDraft } from "./hubRules";
import { HOME_CENTER, HOME_ZOOM, draftShape, placesBounds } from "./map/mapBounds";
import { circleAt, usePlaceCircles, type MapCircle } from "./map/placeLayers";
import { fromMarker, useEditHandles, type ShapeChange } from "./map/useEditHandles";
import { usePlaceMarkers } from "./map/usePlaceMarkers";
import { usePlacesMap } from "./map/usePlacesMap";
import { tileHubAt, usePickedHubMarker, useTileHubLayer } from "./map/tileHubLayer";
import type { TileHub } from "./tileHubs";

type Props = {
  hubs: readonly PlaceHubOverride[];
  draft: HubDraft | null;
  picked: TileHub | null;
  onSelect: (id: string) => void;
  onPickHub: (hub: TileHub) => void;
  onShape: (change: ShapeChange) => void;
};

const DRAFT_ID = "draft";
const PADDING = 56;

export function PlacesMap({ hubs, draft, picked, onSelect, onPickHub, onShape }: Props) {
  const theme = usePanelTheme();
  const { container, map, status } = usePlacesMap(theme);
  const shape = draft ? draftShape(draft) : null;
  const editKey = draft ? (draft.id ?? DRAFT_ID) : null;
  const editingId = draft?.id ?? null;

  const circles = useMemo<MapCircle[]>(() => {
    const drawn: MapCircle[] = hubs
      .filter((hub) => hub.kind === "custom" && hub.radiusMeters && hub.id !== editingId)
      .map((hub) => ({ id: hub.id, latitude: hub.latitude, longitude: hub.longitude, radiusMeters: hub.radiusMeters ?? 0 }));
    if (shape?.radiusMeters) drawn.push({ id: editKey ?? DRAFT_ID, latitude: shape.latitude, longitude: shape.longitude, radiusMeters: shape.radiusMeters });
    return drawn;
  }, [hubs, editingId, editKey, shape?.latitude, shape?.longitude, shape?.radiusMeters]);

  usePlaceCircles(map, circles, editKey, theme);
  usePlaceMarkers(map, { hubs, selectedId: editingId, editingId, onSelect });
  useEditHandles(map, { editKey, shape, onChange: onShape });
  const pickable = useTileHubLayer(map, theme);
  usePickedHubMarker(map, picked);

  const select = useRef(onSelect);
  select.current = onSelect;
  const pick = useRef(onPickHub);
  pick.current = onPickHub;
  const editing = useRef(editKey !== null);
  editing.current = editKey !== null;
  useEffect(() => {
    if (!map) return;
    const onClick = (event: MapMouseEvent) => {
      if (editing.current || fromMarker(event)) return;
      const hub = tileHubAt(map, event);
      if (hub) {
        pick.current(hub);
        return;
      }
      const id = circleAt(map, event);
      if (id) select.current(id);
    };
    map.on("click", onClick);
    return () => {
      map.off("click", onClick);
    };
  }, [map]);

  const showAll = (animate: boolean) => {
    if (!map) return;
    const bounds = placesBounds(hubs);
    if (bounds) map.fitBounds(bounds, { padding: PADDING, maxZoom: 15, duration: animate ? 400 : 0 });
    else map.jumpTo({ center: HOME_CENTER, zoom: HOME_ZOOM });
  };
  const fitted = useRef(false);
  useEffect(() => {
    if (!map || fitted.current || hubs.length === 0) return;
    fitted.current = true;
    showAll(false);
  }, [map, hubs]);

  // Opening a place brings it into view; typing or dragging does not move the map.
  const focusKey = useRef<string | null>(null);
  useEffect(() => {
    if (!map || !editKey || !shape || focusKey.current === editKey) return;
    focusKey.current = editKey;
    const bounds = placesBounds([{ ...shape, radiusMeters: shape.radiusMeters ?? 60 }]);
    if (bounds) map.fitBounds(bounds, { padding: PADDING, maxZoom: 16, duration: 400 });
  }, [map, editKey, shape !== null]);
  useEffect(() => {
    if (!editKey) focusKey.current = null;
  }, [editKey]);

  return (
    <div className="places-map">
      <div ref={container} className="places-map-canvas" role="region" aria-label={COPY.placesMapLabel} />
      {status === "unsupported" || status === "offline" || status === "tilesFailed" ? (
        <p className="places-map-message" role="status">
          {status === "unsupported" ? COPY.placesMapUnsupported : COPY.placesMapNoTiles}
        </p>
      ) : null}
      {draft && !shape ? <p className="places-map-hint" role="status">{COPY.placesPickPoint}</p> : null}
      {!draft && map && status === "ready" && !pickable ? (
        <p className="places-map-hint" role="status">{COPY.placesZoomToPick}</p>
      ) : null}
      <div className="places-map-tools">
        <Button small onClick={() => showAll(true)} disabled={!map}>{COPY.placesShowAll}</Button>
      </div>
    </div>
  );
}
