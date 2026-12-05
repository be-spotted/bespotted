import type { AppLanguage, HubSearchSuggestion, SpotWithMetrics } from "../../../app/types";
import { MIN_SEARCH_QUERY_LENGTH } from "../../../lib/configConstants";
import { searchTokensFor } from "../../../lib/text";
import type { PlaceHub, PlaceHubOverride } from "../placeHubs";
import { postCountLabel } from "../spotPin";

const HUB_SUGGESTION_LIMIT = 5;

// Hubs a search can find: the ones the map builds right now, plus the places
// the admin added or renamed, which are known everywhere. A built hub that
// comes from an admin place stands for it once.
export function hubSearchCandidates(
  hubs: PlaceHub<SpotWithMetrics>[],
  overrides: PlaceHubOverride[],
  language: AppLanguage,
): HubSearchSuggestion[] {
  const builtOverrideIds = new Set(hubs.map((hub) => hub.place.overrideId).filter(Boolean));
  const built = hubs.map<HubSearchSuggestion>((hub) => ({
    kind: "hub",
    id: hub.id,
    title: hub.place.name,
    subtitle: postCountLabel(hub.spots.length, language),
    coordinate: [hub.place.longitude, hub.place.latitude],
    spots: hub.spots,
  }));
  const saved = overrides.flatMap<HubSearchSuggestion>((item) => {
    const name = item.name?.trim();
    const holdsPosts = item.kind === "rename" || (item.kind === "custom" && !!item.radiusMeters);
    if (!name || !holdsPosts || builtOverrideIds.has(item.id)) return [];
    return [
      {
        kind: "hub",
        id: `override:${item.id}`,
        title: name,
        subtitle: "",
        coordinate: [item.longitude, item.latitude],
        spots: [],
      },
    ];
  });
  return [...built, ...saved];
}

const words = (value: string) => searchTokensFor(value).join(" ");

const matchRank = (title: string, query: string) => {
  const name = words(title);
  if (name.startsWith(query)) return 0;
  if (` ${name}`.includes(` ${query}`)) return 1;
  if (name.includes(query)) return 2;
  return -1;
};

// Name matches ignore case and Polish letters. A name that starts with the
// query comes first, then one with a word that does, then any other match.
export function rankHubSuggestions(
  candidates: HubSearchSuggestion[],
  rawQuery: string,
): HubSearchSuggestion[] {
  const query = words(rawQuery);
  if (query.length < MIN_SEARCH_QUERY_LENGTH) return [];
  return candidates
    .map((hub) => ({ hub, rank: matchRank(hub.title, query) }))
    .filter((match) => match.rank >= 0)
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        b.hub.spots.length - a.hub.spots.length ||
        a.hub.title.localeCompare(b.hub.title),
    )
    .slice(0, HUB_SUGGESTION_LIMIT)
    .map((match) => match.hub);
}
