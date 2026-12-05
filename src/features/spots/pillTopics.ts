import { captionTopics } from "./topics";

// The topics a post shows as tags next to its text. The #tags written in the
// text are links already, so only the rest get a tag: all of them (up to 5)
// in the open post, in a feed row only the featured ones and the topic being
// browsed, at most 2.
export function pillTopics(
  spot: { caption: string; topicList: readonly string[] },
  activeTopic: string | null,
  rank: ReadonlyMap<string, number>,
  expanded = false,
): string[] {
  if (!spot.topicList.length) return [];
  const written = captionTopics(spot.caption);
  const unwritten = spot.topicList.filter((topic) => !written.includes(topic));
  if (expanded) return unwritten.slice(0, 5);
  return unwritten
    .filter((topic) => rank.has(topic) || (activeTopic && topic === activeTopic))
    .sort((a, b) => (rank.get(a) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b) ?? Number.MAX_SAFE_INTEGER))
    .slice(0, 2);
}
