import { useEffect, useRef } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import type { SpotWithMetrics } from "@shared/app/types";
import { levelStartZoom, type MapLevel } from "@shared/features/map/mapLevels";
import type { LayoutGroup } from "@shared/features/map/spotLayout";
import type { SpotCitiesPage } from "@shared/lib/api/types";

import type { MapCityTarget } from "@shared/features/map/feed/useMapCities";
import type { MapCtx } from "./controller/useTrustPanelsWeb";
import { countryView } from "@shared/features/map/countryView";
import { keepHubLabelsInside } from "./hubLabelInset";

// Zooming in this close to the city level fetches the points of the city in
// the middle of the view, so they are in before its square splits.
const APPROACH_ZOOMS = 1.5;

type CountryCtx = Pick<
  MapCtx,
  | "mapCities"
  | "refreshMapCities"
  | "prefetchCityPoints"
  | "openCountryCity"
  | "countryReturn"
  | "clearCountryReturn"
  | "choseMapPlace"
>;

const cityOfHub = (cities: SpotCitiesPage | null, hubId: string | undefined) =>
  hubId?.startsWith("city:") ? cities?.cities.find((city) => `city:${city.name}` === hubId) : undefined;

const hubOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>(".place-hub") : null;

// A city merged into a neighbour's square has none of its own: its row lifts
// the square nearest to it.
function markHighlighted(container: HTMLElement, cities: SpotCitiesPage | null) {
  const name = countryView.get().highlighted;
  const target = name ? cities?.cities.find((city) => city.name === name) : undefined;
  let best: HTMLElement | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  const hubs = container.querySelectorAll<HTMLElement>('.place-hub[data-hub-id^="city:"]');
  for (const hub of hubs) {
    const city = cityOfHub(cities, hub.dataset.hubId);
    if (!target || !city) continue;
    const distance = Math.hypot(city.latitude - target.latitude, city.longitude - target.longitude);
    if (distance < bestDistance) {
      best = hub;
      bestDistance = distance;
    }
  }
  for (const hub of hubs) hub.classList.toggle("is-highlighted", hub === best);
}

// The country level: counts load again when the map comes back to it, a city
// the person zooms toward, hovers or taps has its points fetched ahead, a tap
// zooms into the city, where its square splits into areas, and a square and
// its row in the feed panel light up together.
// Only the fields it uses: a spread of the whole screen state would make the
// map layer render again for every change (MapScreenView renders sections
// only when what they read changed).
const countryInputs = (ctx: CountryCtx, level: MapLevel) => ({
  mapCities: ctx.mapCities,
  refreshMapCities: ctx.refreshMapCities,
  prefetchCityPoints: ctx.prefetchCityPoints,
  openCountryCity: ctx.openCountryCity,
  countryReturn: ctx.countryReturn,
  clearCountryReturn: ctx.clearCountryReturn,
  choseMapPlace: ctx.choseMapPlace,
  level,
});

export function useCountryLevel(map: MaplibreMap | null, level: MapLevel, ctx: CountryCtx) {
  const latest = useRef(countryInputs(ctx, level));
  latest.current = countryInputs(ctx, level);
  const { refreshMapCities } = ctx;
  const wasCountry = useRef(false);
  useEffect(() => {
    const country = level === "country";
    // The phone's post cards come back from the country view as a new place,
    // not to the camera they left. Counted before they mount again.
    if (wasCountry.current && !country) latest.current.choseMapPlace();
    wasCountry.current = country;
    countryView.setShown(country);
    if (!country) return;
    refreshMapCities();
    if (latest.current.countryReturn) latest.current.clearCountryReturn();
  }, [level, refreshMapCities]);
  useEffect(() => () => countryView.setShown(false), []);

  useEffect(() => {
    if (!map) return;
    const areasZoom = levelStartZoom("areas");
    const onZoom = () => {
      const { mapCities: cities, level: shown, prefetchCityPoints } = latest.current;
      const zoom = map.getZoom();
      if (shown !== "country" || !cities || zoom < areasZoom - APPROACH_ZOOMS) return;
      const bounds = map.getBounds();
      const center = map.getCenter();
      let nearest: MapCityTarget | null = null;
      let nearestDistance = Number.POSITIVE_INFINITY;
      for (const city of cities.cities) {
        if (!bounds.contains([city.longitude, city.latitude])) continue;
        const distance = Math.hypot(city.longitude - center.lng, city.latitude - center.lat);
        if (distance < nearestDistance) {
          nearest = city;
          nearestDistance = distance;
        }
      }
      if (nearest) prefetchCityPoints(nearest);
    };
    const onHover = (event: PointerEvent) => {
      const city = cityOfHub(latest.current.mapCities, hubOf(event.target)?.dataset.hubId);
      if (!city) return;
      latest.current.prefetchCityPoints(city);
      countryView.setHighlighted(city.name);
    };
    const onLeave = (event: PointerEvent) => {
      const hub = hubOf(event.target);
      if (!hub || hub === hubOf(event.relatedTarget)) return;
      const city = cityOfHub(latest.current.mapCities, hub.dataset.hubId);
      if (city && countryView.get().highlighted === city.name) countryView.setHighlighted(null);
    };
    const container = map.getContainer();
    const mark = () => markHighlighted(container, latest.current.mapCities);
    const unsubscribe = countryView.subscribe(mark);
    const stopInset = keepHubLabelsInside(map);
    map.on("zoom", onZoom);
    map.on("moveend", onZoom);
    container.addEventListener("pointerover", onHover);
    container.addEventListener("pointerout", onLeave);
    return () => {
      unsubscribe();
      stopInset();
      map.off("zoom", onZoom);
      map.off("moveend", onZoom);
      container.removeEventListener("pointerover", onHover);
      container.removeEventListener("pointerout", onLeave);
    };
  }, [map]);

  const openCity = (group: LayoutGroup<SpotWithMetrics>) => {
    if (!group.place) return;
    const { name, latitude, longitude } = group.place;
    latest.current.openCountryCity({ name, latitude, longitude });
  };
  return { openCity };
}
