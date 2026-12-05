import type { AppLanguage, HubSummary, SpotWithMetrics, TopicSearchSuggestion } from "../../../app/types";
import { MIN_SEARCH_QUERY_LENGTH, SPOT_PAGE_SIZE } from "../../../lib/configConstants";
import { hubIdForTopic, searchTokensFor } from "../../../lib/text";
import { postCountLabel } from "../spotPin";

const TOPIC_SUGGESTION_LIMIT = 3;

// The count is the list's first page, so a full page may have more after it.
const topicCountLabel = (count: number, language: AppLanguage) => {
  const label = postCountLabel(count, language);
  return count >= SPOT_PAGE_SIZE ? label.replace(String(count), `${count}+`) : label;
};

const words = (value: string) => searchTokensFor(value).join(" ");

const loadedCounts = (spots: SpotWithMetrics[]) => {
  const counts = new Map<string, number>();
  for (const spot of spots) {
    for (const topic of new Set(spot.topicList)) counts.set(topic, (counts.get(topic) ?? 0) + 1);
  }
  return counts;
};

// Tags that match the query, a leading "#" optional: the tags of the loaded
// posts and the server's tags around. A tag that starts with the query comes
// first, then the one with more posts.
export function matchTopics(
  spots: SpotWithMetrics[],
  rawQuery: string,
  serverTopics: readonly HubSummary[] = [],
): string[] {
  const query = words(rawQuery);
  if (query.length < MIN_SEARCH_QUERY_LENGTH) return [];
  const known = loadedCounts(spots);
  for (const hub of serverTopics) {
    if (hub.kind === "topic" && hub.topic) known.set(hub.topic, Math.max(known.get(hub.topic) ?? 0, hub.postsCount));
  }
  return Array.from(known, ([topic, count]) => {
    const name = words(topic);
    return { topic, count, rank: name.startsWith(query) ? 0 : name.includes(query) ? 1 : -1 };
  })
    .filter((match) => match.rank >= 0)
    .sort((a, b) => a.rank - b.rank || b.count - a.count || a.topic.localeCompare(b.topic))
    .slice(0, TOPIC_SUGGESTION_LIMIT)
    .map((match) => match.topic);
}

// One row per tag. A known count of 0 drops the tag (its list would be
// empty); an unknown count (null or missing) leaves the row without one.
export function topicSuggestions(
  topics: readonly string[],
  counts: ReadonlyMap<string, number | null>,
  language: AppLanguage,
): TopicSearchSuggestion[] {
  return topics
    .filter((topic) => counts.get(topic) !== 0)
    .map((topic) => {
      const count = counts.get(topic);
      return {
        kind: "topic",
        id: hubIdForTopic(topic),
        title: `#${topic}`,
        subtitle: count == null ? "" : topicCountLabel(count, language),
        topic,
      };
    });
}

// The loaded posts as the count: right only where the tag's list is made of
// them (demo, the app).
export function rankTopicSuggestions(
  spots: SpotWithMetrics[],
  rawQuery: string,
  language: AppLanguage,
): TopicSearchSuggestion[] {
  return topicSuggestions(matchTopics(spots, rawQuery), loadedCounts(spots), language);
}
