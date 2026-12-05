import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { NotificationItem, Spot } from "../../../app/types";
import { ApiRequestError } from "../../../lib/api/ApiRequestError";
import type { BespottedApi } from "../../../lib/api/client";
import { NOTIFICATION_POLL_MS } from "../../../lib/configConstants";
import { queryKeys } from "../../../lib/query/queryKeys";
import { isSpotActive } from "../../spots/storage";
import type { TrackEvent } from "../session/useMapSession";
import {
  NOTIFICATION_LIMIT,
  demoNotificationsFor,
  leavesListWhenOpened,
  markAllRead,
  readTargetFor,
  renderableNotifications,
  unreadCount,
  unreadIdsOf,
  withoutNotifications,
  withoutOpened,
} from "./notificationInbox";

const EMPTY: NotificationItem[] = [];

export type NotificationInboxInput = {
  api: BespottedApi;
  currentUserId: string;
  demo: boolean;
  readOnlyGuest: boolean;
  followingIds: ReadonlySet<string>;
  spots: Spot[];
  requireAuth: (reason: string) => boolean;
  track: TrackEvent;
  setSnack: (message: string) => void;
  refreshFailedMessage: string;
  // Only clients that can label a mention ask for them.
  includeMentions?: boolean;
  // Operator alerts open the in-app inbox; the web sends them to the panel.
  includeOperator?: boolean;
};

export function useNotificationInbox({
  api,
  currentUserId,
  demo,
  readOnlyGuest,
  followingIds,
  spots,
  requireAuth,
  track,
  setSnack,
  refreshFailedMessage,
  includeMentions = false,
  includeOperator = true,
}: NotificationInboxInput) {
  const queryClient = useQueryClient();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [demoReadAt, setDemoReadAt] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  const [demoDismissed, setDemoDismissed] = useState<ReadonlySet<string>>(() => new Set());
  // Rows that were unread when the panel last opened and are not opened yet.
  // It lives here, not in the panel, so it survives the panel closing for a
  // post and coming back.
  const [freshNotificationIds, setFreshNotificationIds] = useState<ReadonlySet<string>>(() => new Set());
  const queryKey = useMemo(() => queryKeys.notifications(currentUserId), [currentUserId]);
  const remoteEnabled = !!currentUserId && !demo;

  const remote = useQuery({
    queryKey,
    queryFn: async () => {
      const askedAt = Date.now();
      const inbox = await api.account.inbox(NOTIFICATION_LIMIT, includeMentions, includeOperator);
      // The same answer carries the message badge, so it needs no poll of its
      // own. A count read after this request left (a chat just opened) is newer.
      const unreadKey = queryKeys.messagesUnread(currentUserId);
      const unreadReadAt = queryClient.getQueryState(unreadKey)?.dataUpdatedAt ?? 0;
      if (inbox.messages && unreadReadAt <= askedAt) {
        queryClient.setQueryData(unreadKey, inbox.messages);
      }
      return renderableNotifications(inbox.notifications, isSpotActive);
    },
    enabled: remoteEnabled,
    refetchInterval: NOTIFICATION_POLL_MS,
    staleTime: 0,
  });

  const demoNotifications = useMemo(
    () =>
      demo && currentUserId
        ? withoutNotifications(demoNotificationsFor(spots, followingIds, demoReadAt), demoDismissed)
        : EMPTY,
    [currentUserId, demo, demoDismissed, demoReadAt, followingIds, spots],
  );
  const notifications = demo ? demoNotifications : (remote.data ?? EMPTY);
  // Only a list with no answer yet loads: a poll or a refresh of an empty
  // inbox keeps its empty state instead of flashing the skeleton.
  const notificationsLoading =
    remoteEnabled && notificationsOpen && remote.data === undefined && remote.isFetching;
  const unreadNotificationsCount = useMemo(() => unreadCount(notifications), [notifications]);

  const openRef = useRef(notificationsOpen);
  openRef.current = notificationsOpen;
  const countRef = useRef(notifications.length);
  countRef.current = notifications.length;
  const messageRef = useRef(refreshFailedMessage);
  messageRef.current = refreshFailedMessage;
  useEffect(() => {
    if (!remote.errorUpdatedAt) return;
    if (openRef.current && countRef.current > 0) setSnack(messageRef.current);
  }, [remote.errorUpdatedAt, setSnack]);

  const refetchRemote = remote.refetch;
  const loadNotifications = useCallback(async () => {
    if (!remoteEnabled) return;
    await refetchRemote();
  }, [refetchRemote, remoteEnabled]);

  const markNotificationsRead = useCallback(
    async (spotId?: string, id?: string) => {
      if (readOnlyGuest) return;
      const readAt = new Date().toISOString();
      if (demo) {
        setDemoReadAt((previous) => {
          const next = new Map(previous);
          for (const item of markAllRead(demoNotifications, readAt, spotId, id))
            if (item.readAt === readAt) next.set(item.id, readAt);
          return next;
        });
        return;
      }
      const markCached = () =>
        queryClient.setQueryData<NotificationItem[]>(queryKey, (previous) =>
          previous ? markAllRead(previous, readAt, spotId, id) : previous,
        );
      await queryClient.cancelQueries({ queryKey });
      markCached();
      try {
        await api.account.markNotificationsRead(spotId, id);
        // A poll that started before the server stored the mark returns the
        // old unread rows, so the mark is applied again on top of it.
        markCached();
      } catch {}
    },
    [api, demo, demoNotifications, queryClient, queryKey, readOnlyGuest],
  );

  // Opening a row calms it down at once; the server hears about it only when
  // it is still unread there (opening the panel already marked the rest).
  const markNotificationRead = useCallback(
    (item: NotificationItem) => {
      setFreshNotificationIds((previous) => withoutOpened(previous, notifications, item));
      if (item.readAt) return;
      const { spotId, id } = readTargetFor(item);
      void markNotificationsRead(spotId, id);
    },
    [markNotificationsRead, notifications],
  );

  // `null` removes every notification. Resolves false when the server
  // refused, after the list is reloaded from the server.
  const removeNotifications = useCallback(
    async (id: string | null) => {
      if (readOnlyGuest) return false;
      const ids = new Set(id === null ? notifications.map((item) => item.id) : [id]);
      if (demo) {
        setDemoDismissed((previous) => new Set([...previous, ...ids]));
        return true;
      }
      const removeCached = () =>
        queryClient.setQueryData<NotificationItem[]>(queryKey, (previous) =>
          previous ? withoutNotifications(previous, ids) : previous,
        );
      await queryClient.cancelQueries({ queryKey });
      removeCached();
      try {
        if (id === null) await api.account.clearNotifications();
        else await api.account.dismissNotification(id);
        // A poll that started before the server stored the removal returns
        // the old rows, so the removal is applied again on top of it.
        removeCached();
        return true;
      } catch (error) {
        if (error instanceof ApiRequestError && error.status === 404) return true;
        void refetchRemote();
        return false;
      }
    },
    [api, demo, notifications, queryClient, queryKey, readOnlyGuest, refetchRemote],
  );
  const dismissNotification = useCallback(
    (id: string) => removeNotifications(id),
    [removeNotifications],
  );
  const clearNotifications = useCallback(() => removeNotifications(null), [removeNotifications]);

  const markNotificationOpened = useCallback(
    (item: NotificationItem) => {
      markNotificationRead(item);
      if (leavesListWhenOpened(item)) void removeNotifications(item.id);
    },
    [markNotificationRead, removeNotifications],
  );

  const openNotifications = useCallback(() => {
    if (requireAuth("notifications")) return;
    setNotificationsOpen(true);
    setFreshNotificationIds(unreadIdsOf(notifications));
    track("notifications_opened", { unread_count: unreadNotificationsCount });
    void (async () => {
      await markNotificationsRead();
      await loadNotifications();
    })();
  }, [loadNotifications, markNotificationsRead, notifications, requireAuth, track, unreadNotificationsCount]);

  return {
    clearNotifications,
    dismissNotification,
    freshNotificationIds,
    loadNotifications,
    markNotificationOpened,
    markNotificationRead,
    markNotificationsRead,
    notifications,
    notificationsLoading,
    notificationsOpen,
    openNotifications,
    setNotificationsOpen,
    unreadNotificationsCount,
  };
}

export type NotificationInbox = ReturnType<typeof useNotificationInbox>;
