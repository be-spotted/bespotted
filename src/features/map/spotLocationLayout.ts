import { compareIds } from "../../lib/compareIds";

const EARTH_RADIUS_METERS = 6_371_000;

export const SPOT_CLUSTER_MAX_ZOOM = 15;
export const SPOT_RICH_MARKER_MIN_ZOOM = SPOT_CLUSTER_MAX_ZOOM + 1;
export const COLOCATED_SPOT_DISTANCE_METERS = 28;

type GeoCoordinate = {
  latitude: number;
  longitude: number;
};

type LocatedSpot = GeoCoordinate & { id: string };

export type SpotLocationLayoutItem<T> = {
  groupSize: number;
  offset: [number, number];
  showGroupCount: boolean;
  spot: T;
};

const toRadians = (value: number) => (value * Math.PI) / 180;

const distanceMeters = (a: LocatedSpot, b: LocatedSpot) => {
  const latitudeDelta = toRadians(b.latitude - a.latitude);
  const longitudeDelta = toRadians(b.longitude - a.longitude);
  const latitudeA = toRadians(a.latitude);
  const latitudeB = toRadians(b.latitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(latitudeA) *
      Math.cos(latitudeB) *
      Math.sin(longitudeDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(haversine));
};

// Posts closer than the threshold, directly or through others, share a group.
// Sorted by latitude, a post is measured only against those within the
// threshold north of it: no two posts are closer than their latitudes are.
const groupIndexes = <T extends LocatedSpot>(items: T[], thresholdMeters: number) => {
  const parents = items.map((_, index) => index);
  const find = (index: number): number => {
    if (parents[index] !== index) parents[index] = find(parents[index]);
    return parents[index];
  };
  const union = (a: number, b: number) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parents[rootB] = rootA;
  };

  const byLatitude = items.map((_, index) => index).sort((a, b) => items[a].latitude - items[b].latitude);
  for (let from = 0; from < byLatitude.length; from += 1) {
    const a = byLatitude[from];
    for (let to = from + 1; to < byLatitude.length; to += 1) {
      const b = byLatitude[to];
      if (toRadians(items[b].latitude - items[a].latitude) * EARTH_RADIUS_METERS > thresholdMeters) break;
      if (distanceMeters(items[a], items[b]) <= thresholdMeters) union(a, b);
    }
  }

  const groups = new Map<number, number[]>();
  items.forEach((_, index) => {
    const root = find(index);
    const group = groups.get(root);
    if (group) group.push(index);
    else groups.set(root, [index]);
  });
  return [...groups.values()];
};

const spiderOffset = (position: number, groupSize: number): [number, number] => {
  if (groupSize < 2) return [0, 0];
  const ring = Math.floor(position / 8);
  const positionInRing = position % 8;
  const ringSize = Math.min(8, groupSize - ring * 8);
  const radius = 28 + ring * 28;
  const startAngle = groupSize === 2 ? Math.PI : -Math.PI / 2;
  const angle = startAngle + (2 * Math.PI * positionInRing) / ringSize;
  return [Math.round(Math.cos(angle) * radius), Math.round(Math.sin(angle) * radius)];
};

export function layoutCoLocatedSpots<T extends LocatedSpot>(
  spots: T[],
  distanceThresholdMeters = COLOCATED_SPOT_DISTANCE_METERS,
): SpotLocationLayoutItem<T>[] {
  const locationGroups = groupIndexes(spots, distanceThresholdMeters);

  const result = spots.map<SpotLocationLayoutItem<T>>((spot) => ({
    groupSize: 1,
    offset: [0, 0],
    showGroupCount: false,
    spot,
  }));
  locationGroups.forEach((indexes) => {
    const stableIndexes = [...indexes].sort((a, b) => compareIds(spots[a], spots[b]));
    stableIndexes.forEach((spotIndex, position) => {
      result[spotIndex] = {
        groupSize: stableIndexes.length,
        offset: spiderOffset(position, stableIndexes.length),
        showGroupCount: stableIndexes.length > 1 && position === stableIndexes.length - 1,
        spot: spots[spotIndex],
      };
    });
  });
  return result;
}
