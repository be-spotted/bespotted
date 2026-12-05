import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Map as MaplibreMap, MapSourceDataEvent } from "maplibre-gl";

import type { SpotWithMetrics } from "@shared/app/types";
import { cityMinZoom } from "@shared/features/map/cityZoom";
import type { CountryCities } from "@shared/features/map/countryLayout";
import { marksInView, postsInView, shownLevel, type ViewBox } from "@shared/features/map/levelInView";
import { levelForZoom, MAP_LEVELS, type LevelScale, type MapLevel } from "@shared/features/map/mapLevels";
import type { HubPlace, PlaceHub, PlaceHubOverride } from "@shared/features/map/placeHubs";
import { LEVEL_GROUPING, spotLayout, type SpotLayout } from "@shared/features/map/spotLayout";

import { SPOT_SOURCE_ID } from "./mapLayers";
import { spotFeatureCollection, type LevelLayout, type SpotFeatures } from "./levelFeatures";
import { pinSpreadOf, type PinSpread } from "@shared/features/map/pinSpread";
import { useCalmLayoutInputs } from "./useCalmLayoutInputs";
import { usePinClock } from "@shared/features/map/usePinClock";
import type { TilePlaces } from "./useTilePlaces";

const EMPTY_SPREAD: PinSpread = new Map();
// New posts that change no feature never reach the spots source.
const DATA_DRAWN_FALLBACK_MS = 300;
const NO_PLACES: HubPlace[] = [];

const usesTilePlaces = (level: MapLevel) => level !== "spots" && level !== "country" && LEVEL_GROUPING[level].tilePlaces;

type LevelInputs = {
  spots: SpotWithMetrics[];
  places: HubPlace[];
  overrides: PlaceHubOverride[];
  scale: LevelScale;
  cities: CountryCities | null;
};
type CachedLevel = LevelInputs & { layout: SpotLayout<SpotWithMetrics> };

const sameInputs = (a: LevelInputs, b: LevelInputs) =>
  a.spots === b.spots &&
  a.places === b.places &&
  a.overrides === b.overrides &&
  a.scale.minZoom === b.scale.minZoom &&
  a.scale.cityZoom === b.scale.cityZoom &&
  a.cities === b.cities;

type MapLayoutOptions = {
  spots: SpotWithMetrics[];
  tilePlaces: TilePlaces;
  overrides: PlaceHubOverride[];
  // Post counts per city, for the country level.
  cities: CountryCities | null;
  // The posts for the view and the admin's places are in (useCalmLayoutInputs).
  ready: boolean;
  // Called inside the map's zoom event, before the frame is drawn, so the
  // switch shows at the boundary itself.
  onLevel: (level: MapLevel) => void;
};

type LevelView = { level: MapLevel; scale: LevelScale };

const scaleOf = (map: MaplibreMap): LevelScale => {
  const container = map.getContainer();
  return { minZoom: map.getMinZoom(), cityZoom: cityMinZoom(container.clientWidth, container.clientHeight) };
};

export type Layouts = Map<MapLevel, SpotLayout<SpotWithMetrics>>;

export const placeHubsOf = (layout: SpotLayout<SpotWithMetrics>): PlaceHub<SpotWithMetrics>[] =>
  layout.groups.flatMap((group) =>
    group.place ? [{ id: group.id, place: group.place, spots: group.spots, total: group.total }] : [],
  );

type LevelState = LevelView & { nominal: MapLevel };

const boxOf = (map: MaplibreMap): ViewBox => {
  const bounds = map.getBounds();
  return { west: bounds.getWest(), south: bounds.getSouth(), east: bounds.getEast(), north: bounds.getNorth() };
};

// The level follows the zoom during the gesture, with the hysteresis of
// levelForZoom, but the map is never empty where posts are known
// (shownLevel): it is checked as the map moves and when new posts arrive. The
// scale changes only with the map's size.
function useMapLevel(map: MaplibreMap | null, onLevel: (level: MapLevel) => void, layoutsRef: RefObject<Layouts | null>) {
  const [view, setView] = useState<LevelView>({ level: "areas", scale: { minZoom: 0, cityZoom: 0 } });
  const onLevelRef = useRef(onLevel);
  onLevelRef.current = onLevel;
  const recheck = useRef(() => undefined as void);
  // The level switched to last, ahead of this render's state: new data is
  // shown at it (MapLayerSection), so a switch made as the data lands holds.
  const levelNow = useRef<MapLevel>("areas");
  useEffect(() => {
    if (!map) return;
    const pick = (nominal: MapLevel, previous: MapLevel | null) => {
      const layouts = layoutsRef.current;
      if (!layouts) return nominal;
      const box = boxOf(map);
      const spots = layouts.get("spots")?.pins ?? [];
      const known = postsInView(spots, layouts.get("country"), box);
      return shownLevel(nominal, previous, known, (level) => marksInView(layouts.get(level), box));
    };
    const nominal = levelForZoom(map.getZoom(), null);
    let current: LevelState = { nominal, level: pick(nominal, null), scale: scaleOf(map) };
    levelNow.current = current.level;
    setView(current);
    const update = () => {
      const scale = scaleOf(map);
      const sameScale = scale.minZoom === current.scale.minZoom && scale.cityZoom === current.scale.cityZoom;
      const nextNominal = levelForZoom(map.getZoom(), current.nominal);
      const next = { nominal: nextNominal, level: pick(nextNominal, current.level), scale: sameScale ? current.scale : scale };
      const sameLevel = next.level === current.level;
      current = next;
      levelNow.current = next.level;
      if (sameLevel && sameScale) return;
      if (!sameLevel) onLevelRef.current(next.level);
      setView({ level: next.level, scale: next.scale });
    };
    recheck.current = update;
    map.on("move", update);
    map.on("resize", update);
    return () => {
      recheck.current = () => undefined;
      map.off("move", update);
      map.off("resize", update);
    };
  }, [layoutsRef, map]);
  return { ...view, recheck, levelNow };
}

// The groups of every level, made once per data change, so a level switch
// needs no work and nothing is computed per frame.
export function useMapLayout(map: MaplibreMap | null, options: MapLayoutOptions) {
  const layoutsRef = useRef<Layouts | null>(null);
  const { level, scale, recheck, levelNow } = useMapLevel(map, options.onLevel, layoutsRef);
  const { overrides, places, spots, cities, calm } = useCalmLayoutInputs(map, options);
  // Tile places arrive in batches while the map loads tiles; only the levels
  // that read them are laid out again, the others keep their layout.
  const cache = useRef(new Map<MapLevel, CachedLevel>());
  const layouts = useMemo<Layouts>(
    () =>
      new Map(
        MAP_LEVELS.map(({ level: each }) => {
          const inputs = {
            spots,
            places: usesTilePlaces(each) ? places : NO_PLACES,
            overrides,
            scale,
            cities: each === "country" ? cities : null,
          };
          const hit = cache.current.get(each);
          if (hit && sameInputs(hit, inputs)) return [each, hit.layout];
          const layout = spotLayout({ level: each, ...inputs });
          cache.current.set(each, { ...inputs, layout });
          return [each, layout];
        }),
      ),
    [cities, overrides, places, scale, spots],
  );
  layoutsRef.current = layouts;
  // New posts can fill the zoom's own level, or empty the one held: checked
  // once the map has drawn them, so the level held stays until the next one
  // is on screen.
  useEffect(() => {
    if (!map) return;
    let frame = 0;
    const check = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => recheck.current());
    };
    const onData = (event: MapSourceDataEvent) => {
      if (event.sourceId === SPOT_SOURCE_ID && event.isSourceLoaded) check();
    };
    const fallback = window.setTimeout(check, DATA_DRAWN_FALLBACK_MS);
    map.on("sourcedata", onData);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(fallback);
      map.off("sourcedata", onData);
    };
  }, [layouts, map, recheck]);
  const layout = layouts.get(level) as SpotLayout<SpotWithMetrics>;
  const pinIds = useMemo(() => new Set(layout.pins.map((spot) => spot.id)), [layout]);
  const groupedIds = useMemo(() => new Set(layout.groupOf.keys()), [layout]);
  // A level whose layout did not change keeps its entry, so new city counts
  // touch only the country level.
  const entries = useRef(new Map<SpotLayout<SpotWithMetrics>, LevelLayout>());
  const levels = useMemo(() => {
    const next = [...layouts.values()].map(
      (each) => entries.current.get(each) ?? { layout: each, spread: pinSpreadOf(each.pins) },
    );
    entries.current = new Map(next.map((entry) => [entry.layout, entry]));
    return next;
  }, [layouts]);
  const spread = levels.find((each) => each.layout === layout)?.spread ?? EMPTY_SPREAD;
  // City squares are markers, not features, so the country level never
  // sends the map new data.
  const drawn = useRef<{ levels: LevelLayout[]; clock: number; data: SpotFeatures } | null>(null);
  const clock = usePinClock(spots);
  const data = useMemo(() => {
    const featured = levels.filter((each) => each.layout.level !== "country");
    const before = drawn.current;
    if (
      before?.clock === clock &&
      before.levels.length === featured.length &&
      featured.every((each, index) => each === before.levels[index])
    ) {
      return before.data;
    }
    drawn.current = { levels: featured, clock, data: spotFeatureCollection(featured) };
    return drawn.current.data;
  }, [clock, levels]);
  return { level, levelNow, layouts, layout, pinIds, groupedIds, levels, spread, data, calm };
}
