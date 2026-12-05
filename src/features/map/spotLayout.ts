import { countryGroups, type CountryCities } from "./countryLayout";
import { levelReferenceZoom, type LevelScale, type MapLevel } from "./mapLevels";
import {
  applyPlaceHubOverrides,
  groupSpotsByPlace,
  type HubPlace,
  type PlaceHubOverride,
} from "./placeHubs";
import { placeTree, type PlaceTree } from "./placeTree";

type LocatedSpot = { id: string; latitude: number; longitude: number };

export type SpotGroupKind = "city" | "place" | "area" | "district" | "free";

// Posts drawn as one square. A place group sits on its place, any other group
// on one of its own posts, never on an average, so it does not drift.
export type LayoutGroup<T extends LocatedSpot> = {
  id: string;
  kind: SpotGroupKind;
  place: HubPlace | null;
  latitude: number;
  longitude: number;
  spots: T[];
  // Set on a city square: the city's live posts, most of them not on the map.
  total?: number;
};

export type SpotLayout<T extends LocatedSpot> = {
  level: MapLevel;
  groups: LayoutGroup<T>[];
  // Posts with a pin of their own at this level.
  pins: T[];
  groupOf: Map<string, LayoutGroup<T>>;
};

export type SpotLayoutInput<T extends LocatedSpot> = {
  level: MapLevel;
  spots: T[];
  // Meeting places from the map tiles, used from the hubs level on.
  places: HubPlace[];
  overrides: PlaceHubOverride[];
  // The zooms the far levels measure their pixel rules at.
  scale: LevelScale;
  // Post counts per city, for the country level.
  cities?: CountryCities | null;
};

type GroupedLevel = Exclude<MapLevel, "spots" | "country">;

// How a level groups the posts that no place holds, and which places it uses.
// The country level has its own rules (countryLayout.ts). The radius is how
// far apart on screen, at the level's reference zoom, posts still share a
// square: at the city zoom for areas, about 440 m at zoom
// 13 for districts, about 220 m at zoom 14 for hubs and about 110 m at zoom 15
// for the posts of an opened parent at the inner level in Wrocław. The far
// levels use only the places an admin added, so they never depend on which map
// tiles are loaded; tiles hold every place only from zoom 14.
export const LEVEL_GROUPING: Record<GroupedLevel, { kind: SpotGroupKind; radius: number; tilePlaces: boolean }> = {
  areas: { kind: "area", radius: 72, tilePlaces: false },
  districts: { kind: "district", radius: 72, tilePlaces: false },
  hubs: { kind: "free", radius: 72, tilePlaces: true },
  inner: { kind: "free", radius: 72, tilePlaces: true },
};
const TILE_SIZE = 512;
const NO_PLACES: HubPlace[] = [];

const byId = <T extends LocatedSpot>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const worldPixel = (spot: LocatedSpot, zoom: number) => {
  const size = TILE_SIZE * 2 ** zoom;
  const sin = Math.sin((spot.latitude * Math.PI) / 180);
  return {
    x: ((spot.longitude + 180) / 360) * size,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size,
  };
};

// Greedy grouping: the post with the most free neighbours within the radius
// seeds a group of itself and those neighbours, then the next, until only lone
// posts are left. A tie goes to the most central post, so the square sits in
// the middle of its posts, then to the smaller id (spots come sorted by id).
// In a dense city every post has hundreds of neighbours, so this runs on typed
// arrays with native sorts: a comparator sort per post cost the app hundreds
// of milliseconds per map change on a phone.
const groupAroundSeeds = <T extends LocatedSpot>(spots: T[], radius: number, zoom: number) => {
  const count = spots.length;
  const xs = new Float64Array(count);
  const ys = new Float64Array(count);
  spots.forEach((spot, index) => {
    const point = worldPixel(spot, zoom);
    xs[index] = point.x;
    ys[index] = point.y;
  });
  // A squared distance clearly inside or outside the radius decides alone;
  // one at its rim is measured as Math.hypot does, so no pair changes side.
  const inside = radius * radius * (1 - 1e-9);
  const outside = radius * radius * (1 + 1e-9);
  const within = (a: number, b: number) => {
    const dx = xs[b] - xs[a];
    const dy = ys[b] - ys[a];
    const squared = dx * dx + dy * dy;
    return squared < inside || (squared <= outside && Math.hypot(dx, dy) <= radius);
  };
  const cells = new Map<number, number[]>();
  // World pixels at the levels' zooms stay far below 2^22 cells a side.
  const CELL_ROW = 4194304;
  const cellX = (index: number) => Math.floor(xs[index] / radius);
  const cellY = (index: number) => Math.floor(ys[index] / radius);
  for (let index = 0; index < count; index += 1) {
    const key = cellX(index) * CELL_ROW + cellY(index);
    const cell = cells.get(key);
    if (cell) cell.push(index);
    else cells.set(key, [index]);
  }
  const neighbours: Int32Array[] = [];
  const spread = new Float64Array(count);
  const near: number[] = [];
  for (let index = 0; index < count; index += 1) {
    near.length = 0;
    const cx = cellX(index);
    const cy = cellY(index);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        const cell = cells.get((cx + dx) * CELL_ROW + cy + dy);
        if (!cell) continue;
        for (const other of cell) if (other !== index && within(index, other)) near.push(other);
      }
    }
    const sorted = Int32Array.from(near).sort();
    neighbours.push(sorted);
    let sum = 0;
    for (const other of sorted) sum += Math.hypot(xs[other] - xs[index], ys[other] - ys[index]);
    spread[index] = sum;
  }
  const taken = new Uint8Array(count);
  const free = new Int32Array(count);
  neighbours.forEach((list, index) => {
    free[index] = list.length;
  });
  const groups: { seed: T; members: T[] }[] = [];
  for (;;) {
    let best = -1;
    for (let index = 0; index < count; index += 1) {
      if (taken[index] || free[index] === 0) continue;
      if (best < 0 || free[index] > free[best] || (free[index] === free[best] && spread[index] < spread[best])) {
        best = index;
      }
    }
    if (best < 0) break;
    const picked = [best];
    for (const index of neighbours[best]) if (!taken[index]) picked.push(index);
    const members = Int32Array.from(picked).sort();
    for (const member of members) taken[member] = 1;
    for (const member of members) for (const other of neighbours[member]) free[other] -= 1;
    groups.push({ seed: spots[best], members: Array.from(members, (index) => spots[index]) });
  }
  return groups;
};

const pixelDistance = (a: LocatedSpot, b: LocatedSpot, zoom: number) => {
  const from = worldPixel(a, zoom);
  const to = worldPixel(b, zoom);
  return Math.hypot(to.x - from.x, to.y - from.y);
};

// A place's square and another group's square closer than the group radius
// would cover each other, so they merge: the larger keeps its anchor and its
// name (or none) and takes the other's posts, as overlapping hubs do.
const mergeOverlapping = <T extends LocatedSpot>(
  placeGroups: LayoutGroup<T>[],
  otherGroups: LayoutGroup<T>[],
  radius: number,
  zoom: number,
) => {
  const places = [...placeGroups];
  const others: LayoutGroup<T>[] = [];
  for (const group of otherGroups) {
    let current: LayoutGroup<T> | null = group;
    while (current) {
      const other: LayoutGroup<T> = current;
      const index = places.findIndex((place) => pixelDistance(place, other, zoom) < radius);
      if (index < 0) break;
      const place = places[index];
      const spots = [...place.spots, ...other.spots].sort(byId);
      if (place.spots.length >= other.spots.length) {
        places[index] = { ...place, spots };
        current = null;
      } else {
        places.splice(index, 1);
        current = { ...other, spots };
      }
    }
    if (current) others.push(current);
  }
  return [...places, ...others];
};

type Tree = PlaceTree<HubPlace>;

// The place shown for a post's circle. Up to the hubs level it is the
// outermost circle around it, so a campus counts its buildings' posts. At the
// inner level a circle with circles inside it steps aside for them: the post
// shows under the outermost circle around it without circles inside, or loose
// when it lies in such a parent outside all of its children. A tile place
// stays itself: it gathers posts by distance, so they may lie outside the
// circle around it.
const shownPlaceOf = (level: GroupedLevel, tree: Tree) => (place: HubPlace): HubPlace | null => {
  if (place.radiusMeters === undefined) return place;
  const chain = tree.chainOf(place);
  if (level !== "inner") return chain[chain.length - 1];
  for (let index = chain.length - 1; index >= 0; index -= 1) {
    if (!tree.hasChildCircles(chain[index])) return chain[index];
  }
  return null;
};

type GroupInput<T extends LocatedSpot> = Omit<SpotLayoutInput<T>, "level"> & { level: GroupedLevel; tree: Tree };

const groupPosts = <T extends LocatedSpot>(input: GroupInput<T>): LayoutGroup<T>[] => {
  const { level, scale, overrides, places, spots, tree } = input;
  const zoom = levelReferenceZoom(level, scale);
  const { kind, radius, tilePlaces } = LEVEL_GROUPING[level];
  const { hubs, hubbedSpotIds } = groupSpotsByPlace(
    spots,
    tilePlaces ? places : NO_PLACES,
    zoom,
    overrides,
    shownPlaceOf(level, tree),
  );
  const placeGroups = hubs.map((hub): LayoutGroup<T> => {
    const { latitude, longitude } = hub.place;
    return { id: hub.id, kind: "place", place: hub.place, latitude, longitude, spots: hub.spots };
  });
  const loose = spots.filter((spot) => !hubbedSpotIds.has(spot.id));
  const otherGroups = groupAroundSeeds(loose, radius, zoom).map(
    ({ seed, members }): LayoutGroup<T> => ({
      id: `${kind}:${seed.id}`,
      kind,
      place: null,
      latitude: seed.latitude,
      longitude: seed.longitude,
      spots: members,
    }),
  );
  return mergeOverlapping(placeGroups, otherGroups, radius, zoom);
};

// The inner level is the hubs level with every parent's square opened up:
// only its posts are grouped again, by the inner rules, so everything else
// stays as it was and does not move.
const openParents = <T extends LocatedSpot>(input: GroupInput<T>): LayoutGroup<T>[] =>
  groupPosts({ ...input, level: "hubs" }).flatMap((group) =>
    group.place && input.tree.hasChildCircles(group.place) ? groupPosts({ ...input, spots: group.spots }) : [group],
  );

export function spotLayout<T extends LocatedSpot>(input: SpotLayoutInput<T>): SpotLayout<T> {
  const { level } = input;
  const spots = [...input.spots].sort(byId);
  let groups: LayoutGroup<T>[] = [];
  if (level === "country") {
    const zoom = levelReferenceZoom(level, input.scale);
    groups = countryGroups(spots, input.cities ?? null, zoom).map((city) => ({
      ...city,
      kind: "city",
      latitude: city.place.latitude,
      longitude: city.place.longitude,
    }));
  } else if (level !== "spots") {
    const tree = placeTree(applyPlaceHubOverrides([], input.overrides));
    const grouped = { ...input, level, spots, tree };
    groups = level === "inner" ? openParents(grouped) : groupPosts(grouped);
  }
  const groupOf = new Map<string, LayoutGroup<T>>();
  for (const group of groups) for (const spot of group.spots) groupOf.set(spot.id, group);
  // At the country level a post outside every city square waits for the
  // next level instead of standing as a pin among the cities.
  const pins = level === "country" ? [] : spots.filter((spot) => !groupOf.has(spot.id));
  return { level, groups, pins, groupOf };
}
