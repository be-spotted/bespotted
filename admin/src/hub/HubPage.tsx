import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import type { AdminApi } from "@shared/lib/api/adminApi";
import { userErrorMessage } from "@shared/lib/api/ApiRequestError";

import { COPY } from "../copy";
import { formatTime } from "../format";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { PageHeader } from "../ui/PageHeader";
import { ErrorState, LoadingList, Notice } from "../ui/States";
import { hubView } from "./hubModel";
import { hubQuery } from "./hubQuery";
import { MonthCalendar } from "./MonthCalendar";
import { TodoList } from "./TodoList";

type Props = { admin: AdminApi; userId: string };

export function HubPage({ admin, userId }: Props) {
  const query = useQuery(hubQuery(admin, userId));
  const report = query.data;
  const view = useMemo(
    () => (report?.status === "ok" && report.ics ? hubView(report.ics, new Date(query.dataUpdatedAt)) : null),
    [report, query.dataUpdatedAt],
  );
  const refetch = () => void query.refetch();

  return (
    <>
      <PageHeader
        title={COPY.hubTitle}
        actions={
          <div className="stats-toolbar">
            {view ? <span className="stats-updated">{COPY.statsUpdated} {formatTime(query.dataUpdatedAt)}</span> : null}
            <Button small busy={query.isFetching} onClick={refetch}>{COPY.refresh}</Button>
          </div>
        }
      />
      {query.isError ? (
        <ErrorState title={COPY.hubFailed} message={userErrorMessage(query.error, COPY.hubFailed)} retrying={query.isFetching} onRetry={refetch} />
      ) : !report ? (
        <LoadingList rows={2} />
      ) : report.status === "notConfigured" ? (
        <Notice>{COPY.hubNotConfigured}</Notice>
      ) : !view ? (
        <ErrorState title={COPY.hubFailed} message={COPY.hubUnavailable} retrying={query.isFetching} onRetry={refetch} />
      ) : (
        <div className="hub-body" aria-busy={query.isFetching || undefined}>
          {view.unreadRepeats.length ? <Notice>{COPY.hubUnreadRepeats} {view.unreadRepeats.join(", ")}</Notice> : null}
          <Card as="section" label={COPY.hubCalendarTitle}>
            <MonthCalendar events={view.events} today={view.today} upcoming={view.upcoming} />
          </Card>
          <Card as="section" label={COPY.hubTasksTitle}>
            <div className="card-head">
              <h2>{COPY.hubTasksTitle}</h2>
              <Badge>{view.tasks.length}</Badge>
            </div>
            <TodoList tasks={view.tasks} done={view.doneTasks} />
          </Card>
        </div>
      )}
    </>
  );
}
