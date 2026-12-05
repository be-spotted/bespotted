import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Spot } from "../../../app/types";
import type { BespottedApi } from "../../../lib/api/client";
import type { SpotCitiesPage, SpotCitiesParams } from "../../../lib/api/types";
import { MEETUPS_HUB_ID } from "../../../lib/configConstants";
import { topicFromHubId } from "../../../lib/text";
import { useStoreValue, valueStore } from "../../../lib/valueStore";

import { pointsAreaOf, pointsCoverage, pointsParams, spotFromPoint } from "./mapPoints";
import type { MapCoverage } from "./mapSpotStore";

// Counts older than this load again when the map comes back to the country.
const CITIES_FRESH_MS = 60_000;
const CITIES_RETRY_MS = 1_500;
// A city's points fetched ahead stay good for this long.
const PREFETCH_FRESH_MS = 60_000;
// The points route's widest box around a city's center.
const CITY_POINTS_RADIUS_KM = 49;

type MapCitiesInput = {
  api: BespottedApi;
  demo: boolean;
  readOnlyGuest: boolean;
  activeHubId: string;
  feedFollowingOnly: boolean;
  preferences: { hideOfficialPosts: boolean };
  // The feed's first page is in; the counts never compete with it.
  mapPostsReady: boolean;
  ingestCityPoints: (points: Spot[], coverage: MapCoverage) => void;
};

export type MapCityTarget = { name: string; latitude: number; longitude: number };

type LoadedCities = { key: string; page: SpotCitiesPage; at: number };

// Where the loads keep the counts: the web in its map screen's state, the app
// in a store, so new counts render the country views and not the map screen.
type CitiesHolder = {
  loaded: () => LoadedCities | null;
  setLoaded: (loaded: LoadedCities) => void;
  setFailed: (failed: boolean) => void;
};

// After a feed switch the last counts stay until the new ones replace them.
// Only a first load that failed matters: later ones keep the last counts.
const shownCities = (loaded: LoadedCities | null, failed: boolean) => {
  const mapCities = loaded?.page ?? null;
  return { mapCities, mapCitiesFailed: failed && !mapCities };
};

export function useMapCities(input: MapCitiesInput) {
  const [loaded, setLoaded] = useState<LoadedCities | null>(null);
  const [failed, setFailed] = useState(false);
  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;
  const [holder] = useState<CitiesHolder>(() => ({ loaded: () => loadedRef.current, setLoaded, setFailed }));
  return { ...shownCities(loaded, failed), ...useMapCityLoads(input, holder) };
}

const loadedCities = valueStore<LoadedCities | null>(null);
const citiesFailed = valueStore(false);
const CITIES_STORE: CitiesHolder = { loaded: loadedCities.get, setLoaded: loadedCities.set, setFailed: citiesFailed.set };

export function useMapCitiesInStore(input: MapCitiesInput) {
  useEffect(
    () => () => {
      loadedCities.set(null);
      citiesFailed.set(false);
    },
    [],
  );
  return useMapCityLoads(input, CITIES_STORE);
}

export const useShownMapCities = () => shownCities(useStoreValue(loadedCities), useStoreValue(citiesFailed));

// The country level's post counts per city, for the feed the map is in, and
// the points of a city fetched ahead of zooming into it.
function useMapCityLoads(
  { api, demo, readOnlyGuest, activeHubId, feedFollowingOnly, preferences, mapPostsReady, ingestCityPoints }: MapCitiesInput,
  { loaded: loadedNow, setLoaded, setFailed }: CitiesHolder,
) {
  const { hideOfficialPosts } = preferences;
  const params = useMemo<SpotCitiesParams>(() => {
    const next: SpotCitiesParams = {};
    if (!readOnlyGuest && feedFollowingOnly) next.followingOnly = true;
    if (hideOfficialPosts) next.hideOfficial = true;
    const topic = topicFromHubId(activeHubId);
    if (topic) next.topic = topic;
    if (activeHubId === MEETUPS_HUB_ID) next.meetupOnly = true;
    return next;
  }, [activeHubId, feedFollowingOnly, hideOfficialPosts, readOnlyGuest]);
  const key = `${readOnlyGuest ? "guest" : "user"}|${JSON.stringify(params)}`;
  const [wanted, setWanted] = useState(0);
  const latest = useRef({ key, params, readOnlyGuest });
  latest.current = { key, params, readOnlyGuest };

  const forced = useRef(false);
  useEffect(() => {
    if (demo || !mapPostsReady) return;
    const current = loadedNow();
    const force = forced.current;
    forced.current = false;
    if (!force && current?.key === key && Date.now() - current.at < CITIES_FRESH_MS) return;
    const controller = new AbortController();
    let retry: ReturnType<typeof setTimeout> | undefined;
    // One failed request is often a blip: it tries once more before the
    // country view says the posts could not load.
    const load = (attempt: number) =>
      api.spots.cities(params, { guest: readOnlyGuest, signal: controller.signal }).then(
        (page) => {
          const ok = Array.isArray(page?.cities);
          if (ok) setLoaded({ key, page, at: Date.now() });
          setFailed(!ok);
        },
        () => {
          if (controller.signal.aborted) return;
          if (attempt === 0) retry = setTimeout(() => void load(1), CITIES_RETRY_MS);
          else setFailed(true);
        },
      );
    void load(0);
    return () => {
      controller.abort();
      if (retry) clearTimeout(retry);
    };
  }, [api, demo, key, loadedNow, mapPostsReady, params, readOnlyGuest, setFailed, setLoaded, wanted]);

  // The map shows the country level: counts older than a minute load again;
  // the panel's refresh loads them now.
  const refreshMapCities = useCallback((force = false) => {
    if (force) forced.current = true;
    setWanted((count) => count + 1);
  }, []);

  const prefetched = useRef(new Map<string, number>());
  const prefetchCityPoints = useCallback(
    (city: MapCityTarget) => {
      if (demo) return;
      const { key: feedKey, params: list, readOnlyGuest: guest } = latest.current;
      const id = `${feedKey}|${city.name}`;
      const at = prefetched.current.get(id);
      if (at !== undefined && Date.now() - at < PREFETCH_FRESH_MS) return;
      prefetched.current.set(id, Date.now());
      const area = pointsAreaOf({ center: [city.longitude, city.latitude], radiusKm: CITY_POINTS_RADIUS_KM });
      api.spots.points(pointsParams(area, list), { guest }).then(
        (page) => {
          if (!Array.isArray(page?.points) || latest.current.key !== feedKey) return;
          const spots = page.points.map(spotFromPoint);
          ingestCityPoints(spots, pointsCoverage(spots, area, page.truncated === true));
        },
        () => prefetched.current.delete(id),
      );
    },
    [api, demo, ingestCityPoints],
  );

  return { refreshMapCities, prefetchCityPoints };
}
