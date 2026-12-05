import type { Feature, Point } from "geojson";
import { useEffect, useMemo, useRef } from "react";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import type { CountryCities } from "../countryLayout";
import { MAP_LEVELS, type LevelScale, type MapLevel } from "../mapLevels";
import type { HubPlace, PlaceHubOverride } from "../placeHubs";
import { LEVEL_GROUPING, spotLayout, type SpotLayout } from "../spotLayout";
import { levelFeatures, spreadOfPins, type LevelLayouts, type LevelSpread } from "./levelFeatures";
import { mapView } from "./mapViewStore";

type LevelInputs = {
  spots: SpotWithMetrics[];
  places: HubPlace[];
  overrides: PlaceHubOverride[];
  scale: LevelScale;
  cities: CountryCities | null;
};

type CachedLevel = LevelInputs & { layout: SpotLayout<SpotWithMetrics>; spread: LevelSpread };

const NO_PLACES: HubPlace[] = [];
// The far levels are grouped once the map has rested this long with the same
// posts, one level per task, and never while it moves.
const FAR_LEVELS_AFTER_MS = 400;

const usesTilePlaces = (level: MapLevel) => level !== "spots" && level !== "country" && LEVEL_GROUPING[level].tilePlaces;

const sameInputs = (a: LevelInputs, b: LevelInputs) =>
  a.spots === b.spots &&
  a.places === b.places &&
  a.overrides === b.overrides &&
  a.scale.minZoom === b.scale.minZoom &&
  a.scale.cityZoom === b.scale.cityZoom &&
  a.cities === b.cities;

export type LevelLayoutInput = {
  spots: SpotWithMetrics[];
  // Meeting places from the map tiles, for the hubs levels.
  places: HubPlace[];
  overrides: PlaceHubOverride[];
  cities: CountryCities | null;
  scale: LevelScale;
};

// The groups of each level, made the first time the level is asked for and
// kept while its inputs stay. A pan brings up to 300 new posts, and grouping
// every level for them cost the phone hundreds of milliseconds in the render
// that drew them: only the levels near the one shown are grouped then
// (useLevelSource), the far ones while the map rests (useFarLevels).
export function useLevelLayouts({ spots, places, overrides, cities, scale }: LevelLayoutInput): LevelLayouts {
  const cache = useRef(new Map<MapLevel, CachedLevel>());
  const { minZoom, cityZoom } = scale;
  return useMemo(() => {
    const entry = (level: MapLevel) => {
      const inputs: LevelInputs = {
        spots,
        places: usesTilePlaces(level) ? places : NO_PLACES,
        overrides,
        scale: { minZoom, cityZoom },
        cities: level === "country" ? cities : null,
      };
      let hit = cache.current.get(level);
      if (!hit || !sameInputs(hit, inputs)) {
        const layout = spotLayout({ level, ...inputs });
        hit = { ...inputs, layout, spread: spreadOfPins(layout.pins) };
        cache.current.set(level, hit);
      }
      return hit;
    };
    return { posts: spots, get: (level) => entry(level).layout, spread: (level) => entry(level).spread };
  }, [cities, cityZoom, minZoom, overrides, places, spots]);
}

export type SourceLevel = {
  level: MapLevel;
  layout: SpotLayout<SpotWithMetrics>;
  spread: LevelSpread;
  features: Feature<Point>[];
};

type MadeFeatures = SourceLevel & { language: AppLanguage; clock: number };

const indexOf = (level: MapLevel) => MAP_LEVELS.findIndex((band) => band.level === level);

const nearLevels = (level: MapLevel) => {
  const index = indexOf(level);
  return MAP_LEVELS.filter((_, each) => Math.abs(each - index) <= 1).map((band) => band.level);
};

const sameLevels = (a: readonly SourceLevel[], b: readonly SourceLevel[]) =>
  a.length === b.length && a.every((each, index) => each === b[index]);

// The levels the map holds as data: the one shown, its neighbours, so a switch
// to the next level is a filter change, and the one shown before, which a
// switch's copies start from. A level grouped for these posts stays in until
// the next posts.
export function useLevelSource(layouts: LevelLayouts, level: MapLevel, language: AppLanguage, clock: number) {
  const held = useRef({ layouts, levels: new Set<MapLevel>(), shown: level, source: [] as SourceLevel[] });
  const made = useRef(new Map<MapLevel, MadeFeatures>());
  return useMemo(() => {
    const state = held.current;
    if (state.layouts !== layouts) {
      state.layouts = layouts;
      state.levels = new Set([state.shown]);
    }
    for (const each of nearLevels(level)) state.levels.add(each);
    state.shown = level;
    const source = MAP_LEVELS.filter((band) => state.levels.has(band.level)).map(({ level: each }) => {
      const layout = layouts.get(each);
      const spread = layouts.spread(each);
      const hit = made.current.get(each);
      if (hit && hit.layout === layout && hit.spread === spread && hit.language === language && hit.clock === clock) return hit;
      const next: MadeFeatures = { level: each, layout, spread, language, clock, features: levelFeatures(each, layout, spread, language) };
      made.current.set(each, next);
      return next;
    });
    if (!sameLevels(source, state.source)) state.source = source;
    return state.source;
  }, [clock, language, layouts, level]);
}

// The far levels, grouped while the map rests, so a zoom-out finds them ready:
// grouped at the switch, they held it back long enough for the next switch
// to cut its motion short.
export function useFarLevels(layouts: LevelLayouts, level: MapLevel) {
  useEffect(() => {
    const shown = indexOf(level);
    const far = MAP_LEVELS.map((band) => band.level).sort((a, b) => Math.abs(indexOf(a) - shown) - Math.abs(indexOf(b) - shown));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const next = (index: number) => {
      if (index >= far.length) return;
      if (mapView.isMoving()) {
        timer = setTimeout(() => next(index), FAR_LEVELS_AFTER_MS);
        return;
      }
      layouts.get(far[index]);
      timer = setTimeout(() => next(index + 1), 0);
    };
    timer = setTimeout(() => next(0), FAR_LEVELS_AFTER_MS);
    return () => clearTimeout(timer);
  }, [layouts, level]);
}
