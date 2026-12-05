import type { HubPlace } from "./placeHubs";

type LocatedSpot = { id: string; latitude: number; longitude: number };

// Live posts per city for this viewer and feed (GET /api/spots/cities). A post
// counts toward the nearest listed city within reachKm.
export type CityCount = { name: string; latitude: number; longitude: number; count: number };
export type CountryCities = { reachKm: number; cities: CityCount[] };

export type CityGroup<T extends LocatedSpot> = {
  id: string;
  place: HubPlace;
  // The posts of the city the map already holds, so a split into areas moves
  // them out of the city's square.
  spots: T[];
  // The city's live posts, most of which the map does not hold.
  total: number;
};

// A city square and its name cover about this much at the level's zoom; two
// that would touch merge into the one with more posts, which keeps its name.
const CITY_MERGE_PX = 72;
const TILE_SIZE = 512;
const KM_PER_DEGREE = 111.32;

export const cityGroupId = (name: string) => `city:${name}`;

// The flat distance the backend measures with (backend/src/routes/map_cities.rs).
const distanceKm = (a: LocatedSpot | CityCount, city: CityCount) =>
  Math.hypot(
    (a.latitude - city.latitude) * KM_PER_DEGREE,
    (a.longitude - city.longitude) * KM_PER_DEGREE * Math.cos((city.latitude * Math.PI) / 180),
  );

const worldPixel = (point: { latitude: number; longitude: number }, zoom: number) => {
  const size = TILE_SIZE * 2 ** zoom;
  const sin = Math.sin((point.latitude * Math.PI) / 180);
  return {
    x: ((point.longitude + 180) / 360) * size,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size,
  };
};

export function nearestCity(point: LocatedSpot, country: CountryCities): CityCount | null {
  let best: CityCount | null = null;
  let bestKm = country.reachKm;
  for (const city of country.cities) {
    const km = distanceKm(point, city);
    if (km < bestKm || (km === bestKm && (!best || city.name < best.name))) {
      best = city;
      bestKm = km;
    }
  }
  return best;
}

const cityPlace = (city: CityCount): HubPlace => ({
  id: cityGroupId(city.name),
  name: city.name,
  green: false,
  latitude: city.latitude,
  longitude: city.longitude,
});

// One square per city with posts, on the city itself. Cities whose squares
// would cover each other at the level's zoom (Gdańsk and Gdynia, the Silesian
// cities on a phone) merge into the one with more posts. A post the counts
// leave out (another city, or the counts are older) waits for the next level.
export function countryGroups<T extends LocatedSpot>(
  spots: T[],
  country: CountryCities | null,
  zoom: number,
): CityGroup<T>[] {
  if (!country) return [];
  const cities = country.cities
    .filter((city) => city.count > 0)
    .sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const held = new Map<string, T[]>();
  for (const spot of spots) {
    const city = nearestCity(spot, { reachKm: country.reachKm, cities });
    if (!city) continue;
    const list = held.get(city.name);
    if (list) list.push(spot);
    else held.set(city.name, [spot]);
  }
  const groups: CityGroup<T>[] = [];
  const pixels: { x: number; y: number }[] = [];
  for (const city of cities) {
    const own = held.get(city.name) ?? [];
    const pixel = worldPixel(city, zoom);
    const into = pixels.findIndex((other) => Math.hypot(other.x - pixel.x, other.y - pixel.y) < CITY_MERGE_PX);
    if (into >= 0) {
      const target = groups[into];
      target.spots.push(...own);
      target.total += city.count;
      target.place = { ...target.place, mergedCities: (target.place.mergedCities ?? 0) + 1 };
      continue;
    }
    const place = cityPlace(city);
    groups.push({ id: place.id, place, spots: [...own], total: city.count });
    pixels.push(pixel);
  }
  for (const group of groups) {
    group.spots.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    group.total = Math.max(group.total, group.spots.length);
  }
  return groups;
}
