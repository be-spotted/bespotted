import { useEffect, useState, type ReactNode } from "react";

import { inboxTabs, itemId, tabLabel } from "@shared/features/moderation/inboxModel";
import type { ModerationInboxTab } from "@shared/features/moderation/types";
import { userErrorMessage } from "@shared/lib/api/ApiRequestError";

import type { AdminClient } from "../auth/useAdminClient";
import { COPY } from "../copy";
import { hashForInboxTab, inboxTabFromHash } from "../shell/pages";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { PageHeader } from "../ui/PageHeader";
import { EmptyState, ErrorState, LoadingList, Notice } from "../ui/States";
import { TabPanel, Tabs } from "../ui/Tabs";
import { ItemCard } from "./ItemCard";
import { countLabel, type QueueCount } from "./queues";
import { useItemActions } from "./useItemActions";
import { useQueue, type Queue } from "./useQueue";

type Props = {
  canBanAccounts: boolean;
  client: AdminClient;
  userId: string;
};

function QueueList({ queue, children }: { queue: Queue; children: ReactNode }) {
  if (queue.loading) return <LoadingList />;
  if (queue.error) {
    return (
      <ErrorState
        title={COPY.loadFailed}
        message={userErrorMessage(queue.error, COPY.loadFailed)}
        retrying={queue.fetching}
        onRetry={queue.reload}
      />
    );
  }
  if (queue.items.length === 0) return <EmptyState title={COPY.emptyQueue} />;
  return (
    <>
      <div className="list">{children}</div>
      {queue.hasMore ? (
        <div className="load-more">
          <Button busy={queue.loadingMore} onClick={queue.loadMore}>{COPY.loadMore}</Button>
        </div>
      ) : null}
      {queue.capped ? <Notice>{COPY.queueCapped}</Notice> : null}
    </>
  );
}

function CountBadges({ count, loading }: { count: QueueCount; loading: boolean }) {
  if (loading) return <Badge>...</Badge>;
  const label = countLabel(count, COPY.countNew);
  return (
    <span className="row" aria-label={label} title={label}>
      {count.fresh > 0 ? <Badge tone="accent">{count.fresh > 99 ? "99+" : count.fresh}</Badge> : null}
      {count.fresh > 0 && count.fresh === count.total && !count.more ? null : (
        <Badge>{`${count.total}${count.more ? "+" : ""}`}</Badge>
      )}
    </span>
  );
}

export function InboxPage({ canBanAccounts, client, userId }: Props) {
  const tabs = inboxTabs(canBanAccounts);
  const [chosen, setChosen] = useState<ModerationInboxTab>(() => inboxTabFromHash(window.location.hash) ?? "reports");
  const tab = tabs.includes(chosen) ? chosen : "reports";
  useEffect(() => {
    const sync = () => {
      const linked = inboxTabFromHash(window.location.hash);
      if (linked) setChosen(linked);
    };
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const selectTab = (next: ModerationInboxTab) => {
    setChosen(next);
    window.history.replaceState(null, "", hashForInboxTab(next));
  };
  // Every queue loads at once so each tab can show its count.
  const queues: Record<ModerationInboxTab, Queue> = {
    reports: useQueue(client.request, userId, "reports", true),
    automated: useQueue(client.request, userId, "automated", true),
    hidden: useQueue(client.request, userId, "hidden", true),
    restricted: useQueue(client.request, userId, "restricted", canBanAccounts),
    feedback: useQueue(client.request, userId, "feedback", true),
  };
  const actions = useItemActions(client.admin, userId);
  const queue = queues[tab];
  // A failed item can leave the queue on the reload that follows, taking its
  // card and the server's message with it; the message then shows here.
  const failure = actions.lastFailure;
  const refreshing = tabs.some((name) => queues[name].fetching);

  return (
    <>
      <PageHeader
        title={COPY.inboxTitle}
        description={COPY.inboxSubtitle}
        actions={
          <Button small busy={refreshing} onClick={() => tabs.forEach((name) => queues[name].reload())}>
            {COPY.refresh}
          </Button>
        }
      />
      {!canBanAccounts ? <Notice>{COPY.soloModeOff}</Notice> : null}
      <Tabs
        label={COPY.inboxTitle}
        idPrefix="inbox"
        value={tab}
        onChange={selectTab}
        items={tabs.map((name) => ({
          id: name,
          label: tabLabel(name, COPY),
          badge: <CountBadges count={queues[name].count} loading={queues[name].loading} />,
        }))}
      />
      {actions.notice ? <Notice tone="success">{actions.notice}</Notice> : null}
      {failure && !queue.items.some((item) => itemId(item) === failure.id) ? (
        <Notice tone="error">{failure.text}</Notice>
      ) : null}
      <TabPanel idPrefix="inbox" id={tab}>
        <QueueList queue={queue}>
          {queue.items.map((item) => {
            const id = itemId(item);
            return (
              <ItemCard
                key={`${tab}:${id}`}
                actions={actions}
                canBanAccounts={canBanAccounts}
                id={id}
                item={item}
                tab={tab}
              />
            );
          })}
        </QueueList>
      </TabPanel>
    </>
  );
}
