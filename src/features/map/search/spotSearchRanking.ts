import type { AppLanguage, SpotSearchSuggestion, SpotWithMetrics } from "../../../app/types";
import { MIN_SEARCH_QUERY_LENGTH, SPOT_SUGGESTION_LIMIT } from "../../../lib/configConstants";
import { compactAddressParts, normalizeSearchValue, searchTokensFor } from "../../../lib/text";
import { formatDistance } from "../spotFormatters";

const fieldScore = (normalized: string, tokens: string[], token: string, weight: number) => {
  if (!normalized) return 0;
  if (normalized === token) return weight * 4;
  if (normalized.startsWith(token)) return weight * 3;
  if (tokens.some((part) => part.startsWith(token))) return weight * 2;
  if (normalized.includes(token)) return weight;
  return 0;
};

const scoreSpot = (
  spot: SpotWithMetrics,
  queryTokens: string[],
  normalizedQuery: string,
  nowMs: number,
) => {
  const textScore = queryTokens.reduce(
    (total, token) =>
      total +
      fieldScore(spot.captionNormalized, spot.captionTokens, token, 16) +
      fieldScore(spot.topicNormalized, spot.topicTokens, token, 12) +
      fieldScore(spot.authorNormalized, spot.authorTokens, token, 5) +
      (spot.isMeetup
        ? fieldScore(spot.meetupAliasNormalized, spot.meetupAliasTokens, token, 4)
        : 0),
    0,
  );
  const exactPhraseBonus = spot.searchableNormalized.includes(normalizedQuery) ? 28 : 0;
  const distanceBonus = Number.isFinite(spot.distanceKm)
    ? Math.max(0, 18 - Math.min(18, spot.distanceKm * 2))
    : 0;
  const activityBonus = Math.min(18, (spot.repliesCount ?? 0) * 2 + (spot.likesCount ?? 0));
  const ageHours = Number.isFinite(spot.createdAtMs)
    ? (nowMs - spot.createdAtMs) / 3600000
    : Number.POSITIVE_INFINITY;
  const recencyBonus = Math.max(0, 10 - Math.min(10, ageHours / 12));
  const meetupBonus = spot.isMeetup ? 4 : 0;
  return textScore + exactPhraseBonus + distanceBonus + activityBonus + recencyBonus + meetupBonus;
};

const distanceLabelFor = (distanceKm: number, language: AppLanguage) =>
  Number.isFinite(distanceKm) ? formatDistance(distanceKm, language) : "";

export function rankSpotSuggestions(
  spots: SpotWithMetrics[],
  query: string,
  nowMs = Date.now(),
  // The server names anonymous authors in Polish; the client shows its own label.
  anonymousLabel?: string,
  language: AppLanguage = "pl",
): SpotSearchSuggestion[] {
  const queryTokens = searchTokensFor(query);
  const normalizedQuery = normalizeSearchValue(query);
  if (normalizedQuery.length < MIN_SEARCH_QUERY_LENGTH || !queryTokens.length) return [];

  return spots
    .filter((spot) => queryTokens.every((token) => spot.searchableNormalized.includes(token)))
    .map((spot) => ({ spot, score: scoreSpot(spot, queryTokens, normalizedQuery, nowMs) }))
    .sort((a, b) => {
      if (a.score !== b.score) return b.score - a.score;
      if (a.spot.distanceKm !== b.spot.distanceKm) return a.spot.distanceKm - b.spot.distanceKm;
      return a.spot.createdAt < b.spot.createdAt ? 1 : -1;
    })
    .slice(0, SPOT_SUGGESTION_LIMIT)
    .map(({ spot, score }) => {
      const topicLabel = spot.topicList
        .slice(0, 2)
        .map((topic) => `#${topic}`)
        .join(" ");
      return {
        kind: "spot",
        id: spot.id,
        title: spot.caption,
        subtitle: compactAddressParts([
          spot.isAnonymous && anonymousLabel ? anonymousLabel : spot.authorName,
          distanceLabelFor(spot.distanceKm, language),
          topicLabel,
        ]).join(" · "),
        coordinate: [spot.longitude, spot.latitude],
        score,
        spot,
      };
    });
}
