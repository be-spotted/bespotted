import type { SpotWithMetrics } from "@shared/app/types";
import { pillTopics } from "@shared/features/spots/pillTopics";
import { topicFromHubId, topicIconFor } from "@shared/lib/text";

import { MdiIcon } from "../../ui/MdiIcon";
import { iconPathFor } from "../../ui/icons";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";

// renderTopicPills from useSpotPresentation plus view/SpotTopicPills.
export function SpotTopicPills({
  ctx,
  spot,
  expanded = false,
}: {
  ctx: MapCtx;
  spot: SpotWithMetrics;
  expanded?: boolean;
}) {
  const activeTopic = topicFromHubId(ctx.activeHubId);
  const topics = pillTopics(spot, activeTopic, ctx.featuredTopicRank, expanded);
  if (!topics.length) return null;
  return (
    <div className="topic-pill-row">
      {topics.map((topic) => {
        const active = activeTopic === topic;
        return (
          <button
            key={topic}
            type="button"
            aria-pressed={active}
            className={`topic-pill${active ? " active" : ""}`}
            onClick={(event) => {
              event.stopPropagation();
              if (active) ctx.closeTopicHub();
              else ctx.openTopicHub(topic);
            }}
          >
            <MdiIcon path={iconPathFor(topicIconFor(topic))} size={14} />
            <span className="md-label-small one-line">#{topic}</span>
          </button>
        );
      })}
    </div>
  );
}
