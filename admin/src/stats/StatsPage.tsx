import { useState } from "react";

import type { AdminApi } from "@shared/lib/api/adminApi";
import { userErrorMessage } from "@shared/lib/api/ApiRequestError";

import { COPY } from "../copy";
import { formatTime } from "../format";
import { Button } from "../ui/Button";
import { PageHeader } from "../ui/PageHeader";
import { SegmentedControl } from "../ui/SegmentedControl";
import { ErrorState, Notice, Skeleton } from "../ui/States";
import { ActivityCharts } from "./ActivityCharts";
import { AudienceSection } from "./audience/AudienceSection";
import { StatsTable } from "./StatsTable";
import { StatTiles } from "./StatTiles";
import { DEFAULT_RANGE, RANGES, isQuiet, type Range } from "./statsModel";
import { useOperatorStats } from "./useOperatorStats";

type Props = { admin: AdminApi; userId: string };

const RANGE_OPTIONS = RANGES.map((range) => ({ value: range, label: `${range} ${COPY.statsDaysShort}`, title: `${range} ${COPY.statsDaysWord}` }));

function StatsSkeleton() {
  return (
    <div className="stats-body" role="status" aria-label={COPY.loading}>
      <div className="tiles">
        {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="stats-skeleton-tile" />)}
      </div>
      <div className="charts">
        {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="stats-skeleton-chart" />)}
      </div>
    </div>
  );
}

export function StatsPage({ admin, userId }: Props) {
  const [range, setRange] = useState<Range>(DEFAULT_RANGE);
  const stats = useOperatorStats(admin, userId, range);
  const view = stats.view;

  return (
    <>
      <PageHeader
        title={COPY.statsTitle}
        description={COPY.statsSubtitle}
        actions={
          <div className="stats-toolbar">
            <SegmentedControl label={COPY.statsRange} options={RANGE_OPTIONS} value={range} onChange={setRange} />
            {stats.updatedAt ? (
              <span className="stats-updated">{COPY.statsUpdated} {formatTime(stats.updatedAt)}</span>
            ) : null}
            <Button small busy={stats.fetching} onClick={stats.refetch}>{COPY.refresh}</Button>
          </div>
        }
      />
      <Notice>{COPY.statsNote}</Notice>
      {stats.error && !view ? (
        <ErrorState
          title={COPY.statsFailed}
          message={userErrorMessage(stats.error, COPY.statsFailed)}
          retrying={stats.fetching}
          onRetry={stats.refetch}
        />
      ) : !view ? (
        <StatsSkeleton />
      ) : (
        <div className="stats-body" aria-busy={stats.stale || undefined}>
          {stats.error ? <Notice tone="error">{userErrorMessage(stats.error, COPY.statsFailed)}</Notice> : null}
          {isQuiet(view) ? <Notice>{COPY.statsQuiet}</Notice> : null}
          <StatTiles view={view} />
          <section className="stack" aria-labelledby="days-title">
            <div className="section-head">
              <h2 id="days-title">{COPY.statsChartsTitle}</h2>
              <span className="section-sub">{COPY.statsChartsHint}</span>
            </div>
            <ActivityCharts view={view} />
            <StatsTable view={view} />
          </section>
        </div>
      )}
      <AudienceSection admin={admin} userId={userId} range={range} />
    </>
  );
}
