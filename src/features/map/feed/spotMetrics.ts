import type { Spot, SpotWithMetrics } from "../../../app/types";
import { normalizeSearchValue, searchTokensFor } from "../../../lib/text";
import { parseSpotTopics } from "../../spots/topics";

export const haversineKm = (spot: Pick<Spot, "latitude" | "longitude">, lngLat: readonly number[]) => {
  const rad = Math.PI / 180;
  const dLat = (spot.latitude - lngLat[1]) * rad;
  const dLon = (spot.longitude - lngLat[0]) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lngLat[1] * rad) * Math.cos(spot.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

type SpotSearchText = Omit<SpotWithMetrics, keyof Spot | "createdAtMs" | "distanceKm">;

// The feed and the map hold copies of the same posts and every load makes new
// objects, so the search text is kept by what it is made of.
const REMEMBERED_TEXTS = 1000;
const searchTexts = new Map<string, SpotSearchText>();

function searchTextOf(spot: Spot): SpotSearchText {
  const key = `${spot.caption}\u0000${spot.topics}\u0000${spot.authorName}\u0000${spot.isMeetup ? 1 : 0}`;
  const known = searchTexts.get(key);
  if (known) return known;
  const text = makeSearchText(spot);
  if (searchTexts.size >= REMEMBERED_TEXTS) searchTexts.clear();
  searchTexts.set(key, text);
  return text;
}

function makeSearchText(spot: Spot): SpotSearchText {
  const topicList = parseSpotTopics(spot.topics);
  const topicText = topicList.join(" ");
  const meetupAlias = spot.isMeetup ? "wydarzenie event spotkanie meetup" : "";
  const searchableText = [spot.caption, topicText, spot.authorName, meetupAlias]
    .filter(Boolean)
    .join(" ");
  return {
    topicList,
    captionTokens: searchTokensFor(spot.caption),
    topicTokens: searchTokensFor(topicText),
    authorTokens: searchTokensFor(spot.authorName),
    searchableTokens: searchTokensFor(searchableText),
    topicNormalized: normalizeSearchValue(topicText),
    authorNormalized: normalizeSearchValue(spot.authorName),
    captionNormalized: normalizeSearchValue(spot.caption),
    meetupAliasNormalized: normalizeSearchValue(meetupAlias),
    meetupAliasTokens: searchTokensFor(meetupAlias),
    searchableNormalized: normalizeSearchValue(searchableText),
  };
}

export const withSpotMetrics = (spot: Spot, distanceKm: number): SpotWithMetrics => ({
  ...spot,
  ...searchTextOf(spot),
  distanceKm,
  createdAtMs: new Date(spot.createdAt).getTime(),
});

export type SpotMetricsEntry = { metrics: SpotWithMetrics; spot: Spot };

const sameSpotFields = (left: Spot, right: Spot) => {
  const keys = Object.keys(left) as (keyof Spot)[];
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.is(left[key], right[key]))
  );
};

// normalizeSpotList rebuilds every spot object on each page append, so object
// identity cannot tell an unchanged spot apart. Fields are compared instead.
export function reuseSpotMetrics(
  spots: Spot[],
  distanceKm: (spot: Spot) => number,
  previous: ReadonlyMap<string, SpotMetricsEntry>,
) {
  const entries = new Map<string, SpotMetricsEntry>();
  const list = spots.map((spot) => {
    const cached = previous.get(spot.id);
    const distance = distanceKm(spot);
    let metrics: SpotWithMetrics;
    if (!cached || !sameSpotFields(cached.spot, spot)) {
      metrics = withSpotMetrics(spot, distance);
    } else if (cached.metrics.distanceKm === distance) {
      metrics = cached.metrics;
    } else {
      metrics = { ...cached.metrics, distanceKm: distance };
    }
    entries.set(spot.id, { metrics, spot });
    return metrics;
  });
  return { entries, list };
}
