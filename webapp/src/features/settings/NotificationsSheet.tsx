import {
  mdiCalendarClockOutline,
  mdiCheckCircleOutline,
  mdiClose,
  mdiEyeCheckOutline,
  mdiEyeOffOutline,
  mdiFlagOutline,
  mdiIncognito,
  mdiNotificationClearAll,
  mdiRefresh,
  mdiShieldAlertOutline,
} from "@mdi/js";
import { useEffect, useRef } from "react";

import type { NotificationItem } from "@shared/app/types";
import { isModerationNotification, looksUnread } from "@shared/features/map/notifications/notificationInbox";

import { ModerationNotice } from "./ModerationNotice";
import { ProfileAvatar } from "../../ui/Avatar";
import { Alert } from "../../ui/AlertHost";
import { IconButton } from "../../ui/controls";
import { EmptyState } from "../../ui/EmptyState";
import { MoreMenuButton, type MenuItem } from "../../ui/Menu";
import { IconAvatar } from "../../ui/IconAvatar";
import { RowSkeleton } from "../../ui/RowSkeleton";
import { Sheet, SheetHeader } from "../../ui/Sheet";
import { mediaUrlFor } from "../../lib/media";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import {
  LIKE_NOTIFICATION_KIND,
  likeNotificationText,
} from "@shared/features/map/notifications/likeNotificationCopy";
import {
  REPLY_NOTIFICATION_KIND,
  replyNotificationText,
} from "@shared/features/map/notifications/replyNotificationCopy";
import {
  eventReminderText,
  eventReminderTitle,
  isEventReminder,
} from "@shared/features/map/notifications/eventReminderCopy";
import { MENTION_COPY } from "@shared/i18n/mentionCopy";
import { NOTIFICATIONS_COPY } from "@shared/i18n/notificationsCopy";
import { POST_VIEW_COPY } from "@shared/i18n/postViewCopy";
import { SHELL_COPY } from "@shared/i18n/shellCopy";
import { copyOrOriginal } from "@shared/lib/imageSizes";

const anonymousMention = (item: NotificationItem) => item.kind === "mention" && !item.actorId;

const anonymousNotification = (item: NotificationItem) =>
  (item.kind === "followed_spot" && !!item.spot?.isAnonymous) || anonymousMention(item);

// One glyph per kind of notice: hidden, restored, a decision on your
// account, the outcome of your report, an approved text.
const moderationIcon = (kind: string) =>
  kind === "moderation_hidden"
    ? mdiEyeOffOutline
    : kind === "moderation_restored"
      ? mdiEyeCheckOutline
      : kind === "account_restricted"
        ? mdiShieldAlertOutline
        : kind === "report_outcome"
          ? mdiFlagOutline
          : mdiCheckCircleOutline;

const alertIcon = (item: NotificationItem) =>
  isModerationNotification(item)
    ? moderationIcon(item.kind)
    : isEventReminder(item)
      ? mdiCalendarClockOutline
      : anonymousNotification(item)
        ? mdiIncognito
        : null;

// Port of view/NotificationsSheet. Polling lives in the notifications
// controller (NOTIFICATION_POLL_MS).
export function NotificationsSheet({ ctx }: { ctx: MapCtx }) {
  const { t, notifications } = ctx;
  const listRef = useRef<HTMLDivElement>(null);
  const focusAfterRemove = useRef<number | null>(null);
  // The removed row takes its focus with it, so focus moves to the next row's
  // remove button, or the previous one at the end of the list.
  useEffect(() => {
    const index = focusAfterRemove.current;
    if (index === null) return;
    focusAfterRemove.current = null;
    const buttons = listRef.current?.querySelectorAll<HTMLElement>(".notification-dismiss");
    if (buttons?.length) buttons[Math.min(index, buttons.length - 1)]?.focus();
  }, [notifications]);
  if (!ctx.notificationsOpen) return null;
  const copy = NOTIFICATIONS_COPY[ctx.language];
  const dismiss = (item: NotificationItem, index: number) => {
    focusAfterRemove.current = index;
    void ctx.dismissNotification(item.id).then((ok) => {
      if (!ok) ctx.setSnack(copy.failed);
    });
  };
  const clearAll = () =>
    Alert.alert(copy.clearTitle, copy.clearMessage, [
      { text: t.cancel, style: "cancel" },
      {
        text: copy.clearConfirm,
        style: "destructive",
        onPress: async () => {
          if (!(await ctx.clearNotifications())) ctx.setSnack(copy.failed);
        },
      },
    ]);
  const moreItems: MenuItem[] = [
    { key: "refresh", label: copy.refresh, icon: mdiRefresh, run: () => void ctx.loadNotifications() },
    ...(notifications.length
      ? [{ key: "clear", label: copy.clearAll, icon: mdiNotificationClearAll, tone: "danger" as const, run: clearAll }]
      : []),
  ];
  const openNotification = (item: NotificationItem) => {
    ctx.markNotificationOpened(item);
    ctx.openNotificationSpot(item);
  };
  return (
    <Sheet label={t.notifications}>
      <SheetHeader
        nav={{
          kind: "back",
          language: ctx.language,
          onClick: () => ctx.navigateBack(() => ctx.setNotificationsOpen(false)),
        }}
        title={t.notifications}
      >
        <MoreMenuButton label={POST_VIEW_COPY[ctx.language].more} items={moreItems} />
      </SheetHeader>
      <div className="sheet-scroll" ref={listRef}>
        {!notifications.length ? (
          ctx.notificationsLoading ? (
            <RowSkeleton label={SHELL_COPY[ctx.language].loading} shape="row" />
          ) : (
            <EmptyState title={t.noNotifications} />
          )
        ) : (
          notifications.map((item, index) => (
            <div key={item.id} className="notification-item">
              {isModerationNotification(item) ? (
                <ModerationNotice
                  item={item}
                  language={ctx.language}
                  timestamp={ctx.formatFeedTimestamp(item.createdAt)}
                  icon={alertIcon(item) ?? mdiIncognito}
                  unread={looksUnread(item, ctx.freshNotificationIds)}
                  onExpand={() => ctx.markNotificationRead(item)}
                  onOpenPost={() => openNotification(item)}
                />
              ) : (
                <button
                  type="button"
                  className={`notification-row${looksUnread(item, ctx.freshNotificationIds) ? " unread" : ""}`}
                  onClick={() => openNotification(item)}
                >
                  {alertIcon(item) ? (
                    <IconAvatar icon={alertIcon(item) ?? mdiIncognito} size={40} />
                  ) : (
                    <ProfileAvatar avatarUri={mediaUrlFor(copyOrOriginal(item.actorAvatar, item.actorAvatarSmallUrl))} name={item.actorName} size={40} />
                  )}
                  <span className="notification-text">
                    <span className="notification-title">
                      <span className="notification-headline">
                        <span className="notification-actor">
                          {isEventReminder(item)
                            ? eventReminderTitle(ctx.language)
                            : anonymousMention(item)
                              ? t.anonymousPost
                              : item.actorName}
                        </span>{" "}
                        <span className="notification-kind">
                          {isEventReminder(item)
                            ? eventReminderText(item, ctx.language, Date.now())
                            : item.kind === REPLY_NOTIFICATION_KIND
                            ? replyNotificationText(item, ctx.language)
                            : item.kind === LIKE_NOTIFICATION_KIND
                            ? likeNotificationText(item, ctx.language)
                            : item.kind !== "mention"
                            ? t.newFollowedPost
                            : anonymousMention(item)
                              ? MENTION_COPY[ctx.language].anonymous
                              : MENTION_COPY[ctx.language].mentioned}
                        </span>
                      </span>
                      <span className="notification-date">{ctx.formatFeedTimestamp(item.createdAt)}</span>
                      {looksUnread(item, ctx.freshNotificationIds) ? <span className="notification-unread" aria-hidden="true" /> : null}
                    </span>
                    {item.replyPreview ? <span className="notification-caption">„{item.replyPreview}”</span> : null}
                    {item.spot ? <span className="notification-caption">{item.spot.caption}</span> : null}
                  </span>
                </button>
              )}
              <IconButton
                icon={mdiClose}
                size={18}
                label={copy.dismiss}
                className="notification-dismiss"
                onClick={() => dismiss(item, index)}
              />
            </div>
          ))
        )}
      </div>
    </Sheet>
  );
}
