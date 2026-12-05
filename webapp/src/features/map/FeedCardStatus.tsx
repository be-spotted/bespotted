import { mdiCalendarAccountOutline, mdiCommentOutline, mdiTimerOutline } from "@mdi/js";

import type { AppLanguage, SpotWithMetrics } from "@shared/app/types";
import { isPastEvent } from "@shared/features/spots/eventTime";
import { eventTagParts } from "@shared/features/spots/eventTagParts";
import { timeLeftLabel } from "@shared/features/spots/timeLeft";
import { useMinuteClock } from "@shared/lib/useMinuteClock";

import { MdiIcon } from "../../ui/MdiIcon";

type EventFormat = (spot: SpotWithMetrics, now: number) => string;

function CardEventTag({ spot, format }: { spot: SpotWithMetrics; format: EventFormat }) {
  const now = useMinuteClock();
  const tag = format(spot, now);
  return (
    <span className={`event-tag${isPastEvent(spot, now) ? " past" : ""}`}>
      <MdiIcon path={mdiCalendarAccountOutline} size={14} />
      <span className="visually-hidden">{tag}</span>
      <span className="feed-card-event-parts" aria-hidden="true">
        {eventTagParts(tag).map((part, index) => (
          <span key={index}>{part}</span>
        ))}
      </span>
    </span>
  );
}

// The card's status line: the event time or the time left, then the replies.
export function FeedCardStatus({
  item,
  language,
  formatEventTag,
}: {
  item: SpotWithMetrics;
  language: AppLanguage;
  formatEventTag: EventFormat;
}) {
  const replies = item.repliesCount ?? 0;
  const timeLeft = item.expiresAt ? timeLeftLabel(item.expiresAt, language) : null;
  return (
    <span className="feed-card-status">
      {item.isMeetup ? (
        <CardEventTag spot={item} format={formatEventTag} />
      ) : timeLeft ? (
        <span>
          <MdiIcon path={mdiTimerOutline} size={14} />
          <span className="feed-card-status-text">{timeLeft}</span>
        </span>
      ) : null}
      {replies > 0 ? (
        <span className="feed-card-replies">
          <MdiIcon path={mdiCommentOutline} size={14} />
          {replies}
        </span>
      ) : null}
    </span>
  );
}
