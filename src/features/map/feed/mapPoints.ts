import type { Spot } from "../../../app/types";
import type {
  SpotListParams,
  SpotPoint,
  SpotPointsPage,
  SpotPointsParams,
} from "../../../lib/api/types";
import { distanceCursorForSpot } from "../../spots/spotList";

import { feedAreaBounds, type FeedArea } from "./feedArea";
import type { MapCoverage, MapPointSpot } from "./mapSpotStore";
import { loadMapTopUp, type MapTopUpInput } from "./mapTopUp";

// The points route takes a box of at most 100 km a side
// (backend/src/routes/spot_points.rs); a city view at the min zoom is smaller.
const MAX_POINTS_RADIUS_KM = 49;

export type MapExtras = { points: boolean; spots: Spot[]; coverage: MapCoverage };

export const spotFromPoint = (point: SpotPoint): MapPointSpot => ({
  id: point.id,
  latitude: point.latitude,
  longitude: point.longitude,
  caption: "",
  topics: "",
  isMeetup: !!point.isMeetup,
  meetupAt: point.meetupAt ?? null,
  imageUrl: point.picture ?? null,
  pinPictureUrl: point.pinPicture ?? null,
  isAnonymous: !!point.isAnonymous,
  authorId: "",
  authorName: point.initial ?? "",
  createdAt: point.createdAt,
  expiresAt: point.expiresAt,
  repliesCount: point.repliesCount ?? 0,
  likesCount: point.likesCount ?? 0,
  mapPoint: true,
});

export const pointsAreaOf = (view: FeedArea): FeedArea => ({
  center: view.center,
  radiusKm: Math.min(view.radiusKm, MAX_POINTS_RADIUS_KM),
});

// The route sends the posts nearest the box's center first, like a feed page,
// so a cut list proves as much as a full page does.
export function pointsCoverage(points: Spot[], area: FeedArea, truncated: boolean): MapCoverage {
  const last = points.at(-1);
  return { area, reach: truncated && last ? distanceCursorForSpot(last, area.center).distance : null };
}

export const pointsParams = (area: FeedArea, list: SpotListParams): SpotPointsParams => ({
  ...feedAreaBounds(area),
  followingOnly: list.followingOnly,
  hideOfficial: list.hideOfficial,
  topic: list.topic,
  meetupOnly: list.meetupOnly,
});

// Sent beside the feed's first page, so all pins arrive about when it does.
// A failure answers null: a backend without the route gets the top-up.
export function requestMapPoints(
  view: FeedArea | null,
  list: SpotListParams,
  load: (params: SpotPointsParams) => Promise<SpotPointsPage>,
): Promise<MapExtras | null> {
  if (!view) return Promise.resolve(null);
  const area = pointsAreaOf(view);
  return load(pointsParams(area, list)).then(
    (page) => {
      if (!Array.isArray(page?.points)) return null;
      const spots = page.points.map(spotFromPoint);
      return { points: true, spots, coverage: pointsCoverage(spots, area, page.truncated === true) };
    },
    () => null,
  );
}

export async function loadMapExtras(
  points: Promise<MapExtras | null>,
  topUp: MapTopUpInput,
): Promise<MapExtras | null> {
  const loaded = await points;
  if (!topUp.isCurrent()) return null;
  if (loaded) return loaded;
  const cards = await loadMapTopUp(topUp);
  return cards && { points: false, ...cards };
}
