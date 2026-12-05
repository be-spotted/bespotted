import type { SetStateAction } from "react";

import type { Spot } from "../../../app/types";
import { areSpotListsEqual, distanceCursorForSpot, spotListFingerprint } from "../../spots/spotList";
import { withoutLapsedMedia } from "../../../lib/mediaUrl";

import { isInFeedArea, type FeedArea } from "./feedArea";

// The map draws the feed's posts and the posts it has already shown near the
// view, so zooming and panning never makes a post on screen vanish. The feed
// list itself stays what the feed returned.
export const MAP_SPOT_CAP = 300;
const KEEP_AREA_FACTOR = 2;
// Zooming in never narrows the kept posts below a city view at the map's min
// zoom, so zooming back out finds them still drawn instead of reloading them.
const MIN_KEEP_RADIUS_KM = 40;
// The server's box and isInFeedArea round differently at the edge, so a post
// right on it is not taken as gone.
const COVERED_SHARE = 0.98;

// What a loaded page proves: the server sends the posts in the box nearest the
// anchor first, so a post missing from it in the box and nearer than the
// page's last one is gone. `area: null` is a list of everything there is.
export type MapCoverage = {
  area: FeedArea | null;
  // distanceCursorForSpot of the page's last post; null when the page was not
  // full, so it holds the whole box.
  reach: number | null;
};

// A post the map knows only by its point (the light points route): it draws
// its pin and counts it in groups, and whatever reads the post loads its card
// first. The flag survives copies like the metrics added to each spot.
export type MapPointSpot = Spot & { mapPoint: true };

export const isMapPoint = (spot: Spot) => (spot as Partial<MapPointSpot>).mapPoint === true;

export type MapSpotState = {
  // The feed list as the feed returned it.
  feed: Spot[];
  // Posts only the map holds, never also in the feed list: full cards and
  // points.
  mapOnly: Spot[];
  mapOnlyIds: ReadonlySet<string>;
  // Map-only posts outside it are dropped.
  keep: FeedArea | null;
  // The feed changed into another one: its next list replaces everything.
  fresh: boolean;
  identity: string | null;
  // feed and mapOnly together, the same array while their content is.
  spots: Spot[];
  key: string;
};

export const emptyMapSpots = (): MapSpotState => ({
  feed: [],
  mapOnly: [],
  mapOnlyIds: new Set(),
  keep: null,
  fresh: false,
  identity: null,
  spots: [],
  key: "",
});

export function coverageOf(page: Spot[], area: FeedArea | null, pageSize: number): MapCoverage {
  const last = page.at(-1);
  return {
    area,
    reach: area && last && page.length >= pageSize ? distanceCursorForSpot(last, area.center).distance : null,
  };
}

const isCovered = (spot: Spot, { area, reach }: MapCoverage) => {
  if (!area) return true;
  if (!isInFeedArea(spot, { center: area.center, radiusKm: area.radiusKm * COVERED_SHARE })) return false;
  return reach === null || distanceCursorForSpot(spot, area.center).distance < reach;
};

const isActive = (spot: Spot, now: number) => {
  if (!spot.expiresAt) return true;
  const expiresAt = new Date(spot.expiresAt).getTime();
  return !Number.isFinite(expiresAt) || expiresAt > now;
};

const keepAreaOf = (area: FeedArea): FeedArea => ({
  center: area.center,
  radiusKm: Math.max(area.radiusKm * KEEP_AREA_FACTOR, MIN_KEEP_RADIUS_KM),
});

const sameArea = (left: FeedArea | null, right: FeedArea | null) =>
  left === right ||
  (!!left && !!right && left.radiusKm === right.radiusKm && left.center[0] === right.center[0] && left.center[1] === right.center[1]);

const sameItems = (left: Spot[], right: Spot[]) =>
  left.length === right.length && left.every((spot, index) => spot === right[index]);

const contentKey = (spots: Spot[]) => spots.map(spotListFingerprint).sort().join("\u0002");

type Change = { feed: Spot[]; mapOnly: Spot[]; keep?: FeedArea | null; fresh?: boolean; identity?: string | null };

// Applies the keep rules to the map-only posts: not in the feed, not expired,
// inside the keep area, and at most the cap together with the feed, dropping
// the farthest from the keep area's center first. Their signed pictures lapse
// after ten minutes and only the feed's own list is refreshed, so the web drops
// a lapsed one; the app keeps it and shows the stored picture (mediaUrl.ts).
function settle(previous: MapSpotState, change: Change, now: number): MapSpotState {
  const keep = change.keep === undefined || sameArea(change.keep, previous.keep) ? previous.keep : change.keep;
  const fresh = change.fresh ?? previous.fresh;
  const identity = change.identity === undefined ? previous.identity : change.identity;
  const feed = sameItems(previous.feed, change.feed) ? previous.feed : change.feed;
  const feedIds = new Set(feed.map((spot) => spot.id));
  const known = new Map([...previous.feed, ...previous.mapOnly].map((spot) => [spot.id, spot]));
  const seen = new Set<string>();
  let kept = change.mapOnly.flatMap((spot) => {
    if (seen.has(spot.id) || feedIds.has(spot.id)) return [];
    seen.add(spot.id);
    if (!isActive(spot, now) || (keep && !isInFeedArea(spot, keep))) return [];
    const old = known.get(spot.id);
    return [old && old !== spot && spotListFingerprint(old) === spotListFingerprint(spot) ? old : spot];
  });
  const room = Math.max(0, MAP_SPOT_CAP - feed.length);
  if (kept.length > room) {
    const center = keep?.center;
    const nearest = center
      ? [...kept].sort((a, b) => distanceCursorForSpot(a, center).distance - distanceCursorForSpot(b, center).distance)
      : kept;
    const allowed = new Set(nearest.slice(0, room).map((spot) => spot.id));
    kept = kept.filter((spot) => allowed.has(spot.id));
  }
  kept = withoutLapsedMedia(kept, now / 1000);
  const mapOnly = sameItems(previous.mapOnly, kept) ? previous.mapOnly : kept;
  if (
    feed === previous.feed &&
    mapOnly === previous.mapOnly &&
    keep === previous.keep &&
    fresh === previous.fresh &&
    identity === previous.identity
  ) {
    return previous;
  }
  const changed = feed !== previous.feed || mapOnly !== previous.mapOnly;
  const key = changed ? contentKey([...feed, ...mapOnly]) : previous.key;
  return {
    feed,
    mapOnly,
    mapOnlyIds: mapOnly === previous.mapOnly ? previous.mapOnlyIds : new Set(mapOnly.map((spot) => spot.id)),
    keep,
    fresh,
    identity,
    spots: key === previous.key ? previous.spots : [...feed, ...mapOnly],
    key,
  };
}

// A list the feed loaded. With coverage, the posts it proves gone are
// dropped and the keep area moves to twice the loaded area; without (paging,
// a cached list, a quiet merge) it only adds and updates.
export function ingestFeed(state: MapSpotState, next: Spot[], coverage: MapCoverage | null, now: number) {
  const feed = areSpotListsEqual(state.feed, next) ? state.feed : next;
  const nextIds = new Set(next.map((spot) => spot.id));
  const carried = state.fresh
    ? []
    : [...state.feed, ...state.mapOnly].filter(
        (spot) => !nextIds.has(spot.id) && !(coverage && isCovered(spot, coverage)),
      );
  const keep = coverage ? (coverage.area ? keepAreaOf(coverage.area) : null) : state.keep;
  return settle(state, { feed, mapOnly: carried, keep, fresh: false }, now);
}

// Pages the map asked for itself, past the feed's first page.
export function ingestMapOnly(state: MapSpotState, page: Spot[], coverage: MapCoverage, now: number) {
  const pageIds = new Set(page.map((spot) => spot.id));
  const carried = state.mapOnly.filter((spot) => !pageIds.has(spot.id) && !isCovered(spot, coverage));
  return settle(state, { feed: state.feed, mapOnly: [...page, ...carried] }, now);
}

// Any other change to the feed list: a like, an edit, a delete, a block, a
// hidden post. A function sees the map's cards too, so the same change
// reaches them; a plain list replaces the feed list only. Points stay out:
// they have no text or author for an edit to read, and a list check would drop
// them for their empty caption. A block reloads the feed, whose fresh points
// leave the blocked author's posts out.
export function editFeed(state: MapSpotState, action: SetStateAction<Spot[]>, now: number) {
  if (typeof action !== "function") return settle(state, { feed: action, mapOnly: state.mapOnly }, now);
  const points = state.mapOnly.filter(isMapPoint);
  const cards = points.length ? state.mapOnly.filter((spot) => !isMapPoint(spot)) : state.mapOnly;
  const feed: Spot[] = [];
  const mapOnly: Spot[] = [];
  for (const spot of action([...state.feed, ...cards])) {
    (state.mapOnlyIds.has(spot.id) ? mapOnly : feed).push(spot);
  }
  return settle(state, { feed, mapOnly: [...mapOnly, ...points] }, now);
}

// Points for the whole view. A post whose card the map already holds keeps
// its card, with the point's fresh counts.
export function ingestMapPoints(state: MapSpotState, points: Spot[], coverage: MapCoverage, now: number) {
  const cards = new Map(state.mapOnly.filter((spot) => !isMapPoint(spot)).map((spot) => [spot.id, spot]));
  const page = points.map((point) => {
    const card = cards.get(point.id);
    if (!card) return point;
    return card.repliesCount === point.repliesCount && card.likesCount === point.likesCount
      ? card
      : { ...card, repliesCount: point.repliesCount, likesCount: point.likesCount };
  });
  return ingestMapOnly(state, page, coverage, now);
}

// Points fetched ahead for a city the map is about to open from the country
// level: the kept posts move there, so the city's square splits with them.
export function ingestCityPoints(state: MapSpotState, points: Spot[], coverage: MapCoverage, now: number) {
  if (!coverage.area) return ingestMapPoints(state, points, coverage, now);
  const moved = settle(state, { feed: state.feed, mapOnly: state.mapOnly, keep: keepAreaOf(coverage.area) }, now);
  return ingestMapPoints(moved, points, coverage, now);
}

// Cards loaded for points: they take the points' places.
export function ingestMapCards(state: MapSpotState, cards: Spot[], now: number) {
  const byId = new Map(cards.map((spot) => [spot.id, spot]));
  const mapOnly = state.mapOnly.map((spot) => byId.get(spot.id) ?? spot);
  const added = cards.filter((spot) => !state.mapOnlyIds.has(spot.id));
  return settle(state, { feed: state.feed, mapOnly: [...mapOnly, ...added] }, now);
}

// Posts whose card answered that they are gone.
export function dropMapSpots(state: MapSpotState, ids: ReadonlySet<string>, now: number) {
  return settle(state, { feed: state.feed, mapOnly: state.mapOnly.filter((spot) => !ids.has(spot.id)) }, now);
}

export const pruneMapSpots = (state: MapSpotState, now: number) =>
  settle(state, { feed: state.feed, mapOnly: state.mapOnly }, now);

// Another feed (a hub, Following, another account, hidden official posts)
// makes the posts kept for the old one wrong.
export function forMapFeed(state: MapSpotState, identity: string, now: number) {
  if (identity === state.identity) return state;
  return settle(state, { feed: state.feed, mapOnly: [], fresh: true, identity }, now);
}

export const resetMapSpots = (state: MapSpotState, now: number) =>
  settle(state, { feed: state.feed, mapOnly: [], fresh: true, keep: null }, now);
