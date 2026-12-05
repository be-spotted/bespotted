import type { AdminApi } from "@shared/lib/api/adminApi";
import { userErrorMessage } from "@shared/lib/api/ApiRequestError";

import { COPY } from "../../copy";
import { formatDecimal, formatNumber, formatPercent } from "../../format";
import { StatTile } from "../../ui/StatTile";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import type { Range } from "../statsModel";
import type { ContentStats } from "./audienceTypes";
import { RankedBars } from "./RankedBars";
import { SplitBar } from "./SplitBar";
import { useContentStats } from "./useAudience";

function ContentTiles({ data }: { data: ContentStats }) {
  const median = data.medianMinutesToFirstReply;
  return (
    <div className="tiles">
      <StatTile label={COPY.contentPosts} value={formatNumber(data.posts)} />
      <StatTile label={COPY.contentReplies} value={formatNumber(data.replies)} />
      <StatTile
        label={COPY.contentAnswered}
        value={data.posts > 0 ? formatPercent(data.answeredPosts / data.posts) : "-"}
        detail={formatNumber(data.answeredPosts)}
      />
      <StatTile
        label={COPY.contentMedianReply}
        value={median === null ? "-" : `${formatDecimal(median)} ${COPY.audienceMinutes}`}
      />
      <StatTile label={COPY.contentImpressions} value={formatNumber(data.impressions)} />
      <StatTile label={COPY.contentOpens} value={formatNumber(data.opens)} />
    </div>
  );
}

// Posts by place and time from our own database: every account, no consent
// needed, so it shows even while analytics is not connected.
export function ContentPanels({ admin, userId, range }: { admin: AdminApi; userId: string; range: Range }) {
  const content = useContentStats(admin, userId, range);
  return (
    <>
      <div className="section-head">
        <h3>{COPY.contentTitle}</h3>
        <span className="section-sub">{COPY.contentSub}</span>
      </div>
      {content.status === "loading" ? (
        <Skeleton className="stats-skeleton-chart" />
      ) : content.status === "error" ? (
        <ErrorState title={COPY.contentFailed} message={userErrorMessage(content.error, COPY.contentFailed)} />
      ) : content.data.posts === 0 && content.data.replies === 0 ? (
        <EmptyState title={COPY.contentEmpty} />
      ) : (
        <>
          <ContentTiles data={content.data} />
          <div className="audience-grid">
            <RankedBars title={COPY.contentCities} rows={content.data.cities} />
            <RankedBars title={COPY.contentPlaces} rows={content.data.places} />
            <RankedBars title={COPY.contentTopics} rows={content.data.topics} />
            <RankedBars title={COPY.contentHours} rows={content.data.hours} />
            <RankedBars title={COPY.contentWeekdays} rows={content.data.weekdays} limit={7} />
            <SplitBar title={COPY.contentKinds} parts={content.data.kinds} />
            <SplitBar title={COPY.contentSigning} parts={content.data.signing} />
            <SplitBar title={COPY.contentMedia} parts={content.data.media} />
          </div>
        </>
      )}
    </>
  );
}
