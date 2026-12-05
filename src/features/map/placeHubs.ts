import { compareIds } from "../../lib/compareIds";
import { levelStartZoom } from "./mapLevels";

// Place hubs from the tiles exist between full POI coverage in the tiles
// (zoom 14) and the level where every spot stands alone.
export const PLACE_HUB_MIN_ZOOM = levelStartZoom("hubs");
export const PLACE_HUB_MAX_ZOOM = levelStartZoom("spots");

const GREEN_RADIUS_METERS = 200;
const PLACE_RADIUS_METERS = 90;
// The equirectangular scale the hub rules measure with, near enough at city size.
export const METERS_PER_DEGREE_LATITUDE = 110_540;
export const METERS_PER_DEGREE_LONGITUDE = 111_320;
// Parks and squares win over a cafe at the same distance: they are where
// people actually meet.
const GREEN_DISTANCE_WEIGHT = 0.6;
// A hub never reaches further than this on screen, so it does not hide
// spots far from its marker once zoomed in.
const MAX_REACH_PIXELS = 120;
// The same place repeats across tile edges and as several POIs (a park
// centroid, its playground, its garden).
const SAME_PLACE_METERS = 60;
// Hub marker: a square with a note up to 200px wide above it. Two hubs whose
// markers would overlap merge into the larger one.
const HUB_LABEL_WIDTH = 200;
const HUB_LABEL_HEIGHT = 84;
const MIN_HUB_SPOTS = 2;
// An admin rename or hide holds for the tile place with that name this close
// to the point the admin saved.
const OVERRIDE_MATCH_METERS = 100;

export type HubPlace = {
  id: string;
  name: string;
  green: boolean;
  latitude: number;
  longitude: number;
  // The names the tiles give this place in other languages, so an admin edit
  // made in one language holds in the other.
  aliases?: string[];
  // A city square that took in its neighbours (country level): how many.
  mergedCities?: number;
  // Set on a place the admin added: its own reach in meters.
  radiusMeters?: number;
  // The admin override behind this place: the custom place or the rename.
  overrideId?: string;
  // The tile name an admin rename replaced.
  sourceName?: string;
};

export type PlaceHubOverride = {
  id: string;
  kind: "custom" | "rename" | "hidden";
  name: string | null;
  sourceName: string | null;
  latitude: number;
  longitude: number;
  radiusMeters: number | null;
};

type Point = { latitude: number; longitude: number };
type LocatedSpot = Point & { id: string };

export type PlaceHub<T extends LocatedSpot> = {
  id: string;
  place: HubPlace;
  spots: T[];
  // A city square's live posts, most of them not on the map.
  total?: number;
};

export const metersBetween = (a: Point, b: Point) => {
  const latitude = ((a.latitude + b.latitude) / 2) * (Math.PI / 180);
  const dx = (b.longitude - a.longitude) * METERS_PER_DEGREE_LONGITUDE * Math.cos(latitude);
  const dy = (b.latitude - a.latitude) * METERS_PER_DEGREE_LATITUDE;
  return Math.hypot(dx, dy);
};

// maplibre uses 512px tiles.
const metersPerPixel = (latitude: number, zoom: number) =>
  (40_075_016.686 * Math.cos((latitude * Math.PI) / 180)) / (512 * 2 ** zoom);

const pixelOffset = (from: HubPlace, to: HubPlace, zoom: number) => {
  const scale = metersPerPixel(from.latitude, zoom);
  const latitude = ((from.latitude + to.latitude) / 2) * (Math.PI / 180);
  return {
    dx: ((to.longitude - from.longitude) * 111_320 * Math.cos(latitude)) / scale,
    dy: ((to.latitude - from.latitude) * 110_540) / scale,
  };
};

const markersOverlap = (a: HubPlace, b: HubPlace, zoom: number) => {
  const { dx, dy } = pixelOffset(a, b, zoom);
  return Math.abs(dx) < HUB_LABEL_WIDTH && Math.abs(dy) < HUB_LABEL_HEIGHT;
};

const isCustom = (place: HubPlace) => place.radiusMeters !== undefined;

const sameName = (a: string, b: string) =>
  a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

const matchesOverride = (place: HubPlace, override: PlaceHubOverride) => {
  const source = override.sourceName;
  if (!source || metersBetween(place, override) > OVERRIDE_MATCH_METERS) return false;
  return [place.name, ...(place.aliases ?? [])].some((name) => sameName(name, source));
};

// Hidden tile places drop out, renamed ones take the admin's name, and the
// places the admin added join the list.
export function applyPlaceHubOverrides(places: HubPlace[], overrides: PlaceHubOverride[]) {
  if (!overrides.length) return places;
  const edited: HubPlace[] = [];
  for (const place of places) {
    if (overrides.some((item) => item.kind === "hidden" && matchesOverride(place, item))) continue;
    const rename = overrides.find(
      (item) => item.kind === "rename" && item.name && matchesOverride(place, item),
    );
    edited.push(
      rename?.name
        ? { ...place, name: rename.name, overrideId: rename.id, sourceName: place.name }
        : place,
    );
  }
  for (const item of overrides) {
    if (item.kind !== "custom" || !item.name || !item.radiusMeters) continue;
    edited.push({
      id: `custom:${item.id}`,
      name: item.name,
      green: false,
      latitude: item.latitude,
      longitude: item.longitude,
      radiusMeters: item.radiusMeters,
      overrideId: item.id,
    });
  }
  return edited;
}

// The same order as localeCompare, without building a collator per call: every
// level's layout dedupes hundreds of tile places.
const byLocale = new Intl.Collator().compare;

const dedupePlaces = (places: HubPlace[]) => {
  const kept: HubPlace[] = [];
  const keptByName = new Map<string, HubPlace[]>();
  const ordered = [...places].sort(
    (a, b) =>
      Number(isCustom(b)) - Number(isCustom(a)) ||
      Number(b.green) - Number(a.green) ||
      byLocale(a.id, b.id),
  );
  for (const place of ordered) {
    const named = keptByName.get(place.name) ?? [];
    if (named.some((other) => metersBetween(other, place) <= SAME_PLACE_METERS)) continue;
    named.push(place);
    keptByName.set(place.name, named);
    kept.push(place);
  }
  return kept;
};

// A place the admin added holds every spot inside its own radius, however far
// that reaches on screen. Of several around a spot the smallest wins, so a
// building inside a campus keeps its own posts.
const customPlaceFor = (spot: Point, places: HubPlace[]) => {
  let best: { place: HubPlace; meters: number; radius: number } | null = null;
  for (const place of places) {
    const meters = metersBetween(spot, place);
    const radius = place.radiusMeters ?? 0;
    if (meters > radius) continue;
    const better =
      !best ||
      radius < best.radius ||
      (radius === best.radius && (meters < best.meters || (meters === best.meters && place.id < best.place.id)));
    if (better) best = { place, meters, radius };
  }
  return best?.place ?? null;
};

const firstAtLatitude = (places: HubPlace[], latitude: number) => {
  let low = 0;
  let high = places.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (places[middle].latitude < latitude) low = middle + 1;
    else high = middle;
  }
  return low;
};

const tileReachMeters = (place: HubPlace, maxReach: number) =>
  Math.min(place.green ? GREEN_RADIUS_METERS : PLACE_RADIUS_METERS, maxReach);

const maxReachMeters = (latitude: number, zoom: number) =>
  MAX_REACH_PIXELS * metersPerPixel(latitude, zoom);

// How far a place gathers posts at this zoom: its own radius for a place the
// admin added, otherwise the tile reach. placeForPoint uses the same rule.
export const hubReachMeters = (place: HubPlace, zoom = PLACE_HUB_MIN_ZOOM) =>
  place.radiusMeters ?? tileReachMeters(place, maxReachMeters(place.latitude, zoom));

// The places come sorted by latitude, so only those within the widest reach
// north and south are measured. Which one wins does not depend on the order.
const nearestPlace = (spot: Point, places: HubPlace[], maxReach: number) => {
  let best: { place: HubPlace; score: number } | null = null;
  const reach = Math.min(GREEN_RADIUS_METERS, maxReach) / METERS_PER_DEGREE_LATITUDE;
  const north = spot.latitude + reach;
  for (let index = firstAtLatitude(places, spot.latitude - reach); index < places.length; index += 1) {
    const place = places[index];
    if (place.latitude > north) break;
    const radius = tileReachMeters(place, maxReach);
    // The north-south distance alone already rules most places out.
    if (Math.abs(place.latitude - spot.latitude) * METERS_PER_DEGREE_LATITUDE > radius) continue;
    const meters = metersBetween(spot, place);
    if (meters > radius) continue;
    const score = meters * (place.green ? GREEN_DISTANCE_WEIGHT : 1);
    if (!best || score < best.score || (score === best.score && place.id < best.place.id)) {
      best = { place, score };
    }
  }
  return best?.place ?? null;
};

// The places to choose from, made once per set of tile places and edits: the
// levels ask for the same ones several times per data change.
type ResolvedPlaces = { custom: HubPlace[]; tile: HubPlace[]; latitude: number | null };
const resolvedPlaces = new WeakMap<HubPlace[], WeakMap<PlaceHubOverride[], ResolvedPlaces>>();

const resolvePlaces = (places: HubPlace[], overrides: PlaceHubOverride[]): ResolvedPlaces => {
  const known = resolvedPlaces.get(places)?.get(overrides);
  if (known) return known;
  const unique = dedupePlaces(applyPlaceHubOverrides(places, overrides));
  const resolved: ResolvedPlaces = {
    custom: unique.filter(isCustom),
    tile: unique.filter((place) => !isCustom(place)).sort((a, b) => a.latitude - b.latitude),
    latitude: unique.length ? unique[0].latitude : null,
  };
  const byOverrides = resolvedPlaces.get(places) ?? new WeakMap<PlaceHubOverride[], ResolvedPlaces>();
  byOverrides.set(overrides, resolved);
  resolvedPlaces.set(places, byOverrides);
  return resolved;
};

// The place a point joins: a place the admin added whose radius holds it,
// otherwise the nearest tile place in reach at this zoom.
const placeResolver = (places: HubPlace[], zoom: number, overrides: PlaceHubOverride[]) => {
  const { custom, tile, latitude } = resolvePlaces(places, overrides);
  if (latitude === null) return null;
  const maxReach = maxReachMeters(latitude, zoom);
  return (point: Point) => customPlaceFor(point, custom) ?? nearestPlace(point, tile, maxReach);
};

// Which place a new post at this point would gather under, by the same rule
// the map uses for its hubs.
export function placeForPoint(
  point: Point,
  places: HubPlace[],
  overrides: PlaceHubOverride[] = [],
  zoom = PLACE_HUB_MIN_ZOOM,
): HubPlace | null {
  return placeResolver(places, zoom, overrides)?.(point) ?? null;
}

// How many of these spots a place the admin adds or moves would gather, with
// the other added places still taking the spots closer to them.
export function spotsJoiningCustomPlace(
  spots: Point[],
  draft: PlaceHubOverride,
  overrides: PlaceHubOverride[],
) {
  const others = overrides.filter((item) => item.kind === "custom" && item.id !== draft.id);
  const placeFor = placeResolver([], PLACE_HUB_MIN_ZOOM, [
    ...others,
    { ...draft, kind: "custom", name: draft.name?.trim() || draft.id },
  ]);
  if (!placeFor) return 0;
  const id = `custom:${draft.id}`;
  return spots.filter((spot) => placeFor(spot)?.id === id).length;
}

// Spots near a meeting place (park, square, cafe, culture) gather in a hub
// on that place, named after it. Hubs too close on screen merge into the
// larger one. Spots without a place nearby stay for regular clustering. Admin
// overrides hide or rename tile places and add places of their own, which
// win over tile places. The pixel rules are measured at the level's fixed
// reference zoom, never the live one, so hubs do not regroup while zooming.
// shownPlace maps the place a spot joins to the place shown for it, such as
// the campus around a building, or to none, leaving the spot loose.
export function groupSpotsByPlace<T extends LocatedSpot>(
  spots: T[],
  places: HubPlace[],
  zoom: number,
  overrides: PlaceHubOverride[] = [],
  shownPlace: (place: HubPlace) => HubPlace | null = (place) => place,
): { hubs: PlaceHub<T>[]; hubbedSpotIds: Set<string> } {
  const empty = { hubs: [], hubbedSpotIds: new Set<string>() };
  const placeFor = placeResolver(places, zoom, overrides);
  if (!placeFor) return empty;

  const byPlace = new Map<string, { place: HubPlace; spots: T[] }>();
  for (const spot of spots) {
    const joined = placeFor(spot);
    const place = joined && shownPlace(joined);
    if (!place) continue;
    const group = byPlace.get(place.id) ?? { place, spots: [] };
    group.spots.push(spot);
    byPlace.set(place.id, group);
  }

  // Single spots by a place stay loose: merging them would pull a spot into
  // a hub far from its own place.
  const ordered = [...byPlace.values()]
    .filter((group) => group.spots.length >= MIN_HUB_SPOTS)
    .sort(
      (a, b) =>
        Number(isCustom(b.place)) - Number(isCustom(a.place)) ||
        b.spots.length - a.spots.length ||
        Number(b.place.green) - Number(a.place.green) ||
        byLocale(a.place.id, b.place.id),
    );

  const hubs: PlaceHub<T>[] = [];
  for (const group of ordered) {
    const host = hubs.find((hub) => markersOverlap(hub.place, group.place, zoom));
    if (host) {
      host.spots.push(...group.spots);
      continue;
    }
    hubs.push({ id: `place:${group.place.id}`, place: group.place, spots: [...group.spots] });
  }
  for (const hub of hubs) hub.spots.sort(compareIds);

  return {
    hubs,
    hubbedSpotIds: new Set(hubs.flatMap((hub) => hub.spots.map((spot) => spot.id))),
  };
}
