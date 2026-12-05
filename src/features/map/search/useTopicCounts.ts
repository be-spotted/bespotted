import { useEffect, useMemo, useRef, useState } from "react";

import type { BespottedApi } from "../../../lib/api/client";
import type { SpotListParams } from "../../../lib/api/types";
import { SPOT_PAGE_SIZE } from "../../../lib/configConstants";
import { hubIdForTopic } from "../../../lib/text";
import { feedListParams, feedQuery, type FeedQueryInput } from "../feed/feedQueryKey";

// What a tag's list is asked with besides the tag: the place and filters the
// feed is on. Opening a tag ends Following, so it never applies here.
export type TopicListScope = Pick<FeedQueryInput, "area" | "currentUserId" | "hideOfficialPosts" | "position" | "readOnlyGuest">;

// The first page a tag's list asks for when it opens (feedLoad), so the count
// is the posts that list shows.
export function topicListParams(topic: string, scope: TopicListScope): SpotListParams {
  const activeHubId = hubIdForTopic(topic);
  const query = feedQuery({ ...scope, activeHubId, feedFollowingOnly: false });
  const params = feedListParams(query, { activeHubId, area: scope.area, hideOfficialPosts: scope.hideOfficialPosts });
  params.limit = SPOT_PAGE_SIZE;
  return params;
}

const requestKey = (params: SpotListParams) => JSON.stringify(params);

// The post count of each tag row, from the server's answer to the request the
// tag's list makes. The loaded posts are the current feed (Events holds only
// events, a zoomed map only its area), so counting them disagreed with the
// list. null: the server did not answer, the row shows no count and the
// next query asks again.
export function useTopicCounts({
  api,
  scope,
  topics,
}: {
  api: BespottedApi;
  scope: TopicListScope | null;
  topics: readonly string[];
}) {
  const [answers, setAnswers] = useState<ReadonlyMap<string, number | null>>(new Map());
  const asked = useRef(new Set<string>());
  const topicsKey = topics.join("\n");
  const requests = useMemo(
    () =>
      scope && topicsKey
        ? topicsKey.split("\n").map((topic) => ({ topic, params: topicListParams(topic, scope) }))
        : [],
    [scope, topicsKey],
  );
  useEffect(() => {
    if (!scope) return;
    for (const { params } of requests) {
      const key = requestKey(params);
      if (asked.current.has(key)) continue;
      asked.current.add(key);
      api.spots
        .list(params, { guest: scope.readOnlyGuest })
        .then(
          (list) => list.length,
          () => {
            asked.current.delete(key);
            return null;
          },
        )
        .then((count) => setAnswers((current) => new Map(current).set(key, count)));
    }
  }, [api, requests, scope]);
  return useMemo(() => {
    const counts = new Map<string, number | null>();
    for (const { topic, params } of requests) {
      const key = requestKey(params);
      if (answers.has(key)) counts.set(topic, answers.get(key) ?? null);
    }
    return { counts, pending: counts.size < requests.length };
  }, [answers, requests]);
}
