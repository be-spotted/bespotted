import { useState, type ReactNode } from "react";

import type { AdminApi } from "@shared/lib/api/adminApi";
import { userErrorMessage } from "@shared/lib/api/ApiRequestError";

import { COPY } from "../../copy";
import { formatDecimal, formatNumber, formatPercent } from "../../format";
import { Badge } from "../../ui/Badge";
import { Button } from "../../ui/Button";
import { StatTile } from "../../ui/StatTile";
import { EmptyState, ErrorState, Notice, Skeleton } from "../../ui/States";
import { compare, type Range } from "../statsModel";
import { Delta } from "../StatTiles";
import type { AudiencePanel, AudienceStats } from "./audienceTypes";
import { ContentPanels } from "./ContentPanels";
import { FunnelSteps } from "./FunnelSteps";
import { GapCard } from "./GapCard";
import { RankedBars } from "./RankedBars";
import { SplitBar } from "./SplitBar";
import { useAudience } from "./useAudience";

function AudienceTiles({ data, range }: { data: AudienceStats; range: Range }) {
  const people = data.newVisitors + data.returningVisitors;
  return (
    <div className="tiles">
      <StatTile
        label={COPY.audienceVisitors}
        value={formatNumber(data.visitors)}
        delta={<Delta comparison={compare(data.visitors, data.previousVisitors)} range={range} />}
      />
      <StatTile
        label={COPY.audienceSessions}
        value={formatNumber(data.sessions)}
        delta={<Delta comparison={compare(data.sessions, data.previousSessions)} range={range} />}
      />
      <StatTile
        label={COPY.audienceNew}
        value={people > 0 ? formatPercent(data.newVisitors / people) : "-"}
        detail={`${formatNumber(data.newVisitors)} ${COPY.audienceNewWord}, ${formatNumber(data.returningVisitors)} ${COPY.audienceReturningWord}`}
      />
      <StatTile
        label={COPY.audienceSessionsPerVisitor}
        value={data.visitors > 0 ? formatDecimal(data.sessions / data.visitors) : "-"}
      />
      <StatTile
        label={COPY.audienceSessionLength}
        value={data.sessionSeconds === null ? "-" : `${formatDecimal(data.sessionSeconds / 60)} ${COPY.audienceMinutes}`}
      />
    </div>
  );
}

function AudiencePanels({ data, range }: { data: AudienceStats; range: Range }) {
  const card = (panel: AudiencePanel, title: string, chart: () => ReactNode) => {
    const gap = data.gaps[panel];
    return gap ? <GapCard key={panel} title={title} gap={gap} panel={panel} /> : chart();
  };
  return (
    <>
      {card("tiles", COPY.audienceVisitors, () => <AudienceTiles data={data} range={range} />)}
      <div className="audience-grid">
        {card("funnel", COPY.audienceFunnel, () => <FunnelSteps key="funnel" steps={data.funnel} />)}
        {card("devices", COPY.audienceDevices, () => <SplitBar key="devices" title={COPY.audienceDevices} parts={data.devices} />)}
        {card("platforms", COPY.audiencePlatforms, () => <SplitBar key="platforms" title={COPY.audiencePlatforms} parts={data.platforms} />)}
        {card("browsers", COPY.audienceBrowsers, () => <SplitBar key="browsers" title={COPY.audienceBrowsers} parts={data.browsers} />)}
        {card("appVersions", COPY.audienceVersions, () => <RankedBars key="versions" title={COPY.audienceVersions} rows={data.appVersions} />)}
        {card("events", COPY.audienceEvents, () => <RankedBars key="events" title={COPY.audienceEvents} rows={data.events} />)}
        {card("entrySources", COPY.audienceEntrySources, () => <RankedBars key="entry" title={COPY.audienceEntrySources} rows={data.entrySources} />)}
        {card("referrers", COPY.audienceReferrers, () => <RankedBars key="referrers" title={COPY.audienceReferrers} rows={data.referrers} />)}
        {card("countries", COPY.audienceCountries, () => <RankedBars key="countries" title={COPY.audienceCountries} rows={data.countries} />)}
      </div>
    </>
  );
}

export function AudienceSection({ admin, userId, range }: { admin: AdminApi; userId: string; range: Range }) {
  const [preview, setPreview] = useState(false);
  const audience = useAudience(admin, userId, range, preview);
  return (
    <section className="stack" aria-labelledby="audience-title">
      <div className="section-head">
        <h2 id="audience-title">{COPY.audienceTitle}</h2>
        {audience.status === "ready" && audience.sample ? <Badge tone="outline">{COPY.audienceSampleBadge}</Badge> : null}
        <span className="spacer" />
        {preview ? <Button small variant="quiet" onClick={() => setPreview(false)}>{COPY.audienceHidePreview}</Button> : null}
      </div>
      {audience.status === "loading" ? (
        <Skeleton className="stats-skeleton-chart" />
      ) : audience.status === "error" ? (
        <ErrorState title={COPY.audienceFailed} message={userErrorMessage(audience.error, COPY.audienceFailed)} />
      ) : audience.status === "unavailable" ? (
        <EmptyState title={COPY.audienceUnavailable}>
          <p>{COPY.audienceUnavailableBody}</p>
          <p className="state-action">
            <Button small onClick={() => setPreview(true)}>{COPY.audienceShowPreview}</Button>
          </p>
        </EmptyState>
      ) : (
        <>
          <Notice>{COPY.audienceOptIn}</Notice>
          <AudiencePanels data={audience.data} range={range} />
        </>
      )}
      <ContentPanels admin={admin} userId={userId} range={range} />
    </section>
  );
}
