import React from "react";
import { FlatList, Linking, View } from "react-native";

import { useAppToast } from "../../app/AppOverlays";
import type { AppLanguage, NotificationItem } from "../../app/types";
import type { COPY } from "../../i18n/copy";
import { NOTIFICATIONS_COPY } from "../../i18n/notificationsCopy";
import { POST_VIEW_COPY } from "../../i18n/postViewCopy";
import { SHELL_COPY } from "../../i18n/shellCopy";
import { copyOrOriginal } from "../../lib/imageSizes";
import { mediaUrlFor } from "../../lib/media";
import { Avatar, IconAvatar } from "../../ui/lists/Avatar";
import { EmptyState } from "../../ui/lists/EmptyState";
import { RowSkeleton } from "../../ui/lists/Skeleton";
import { Alert } from "../../ui/overlays/alertQueue";
import { MoreMenuButton, type MenuItem } from "../../ui/overlays/Menu";
import { Sheet, SheetHeader } from "../../ui/overlays/Sheet";
import { operatorPanelLink } from "../moderation/operatorInboxRequest";
import { isModerationNotification, looksUnread, operatorTabFor } from "../map/notifications/notificationInbox";
import type { NotificationInbox } from "../map/notifications/useNotificationInbox";
import type { GoBackContext } from "../map/navigation/useLayerBack";
import { ModerationNotice } from "./ModerationNotice";
import { NotificationRow } from "./NotificationRow";
import { notificationGlyph, notificationHeadline } from "./notificationRowText";

type NotificationsSheetContext = GoBackContext &
  Pick<
    NotificationInbox,
    | "clearNotifications"
    | "freshNotificationIds"
    | "loadNotifications"
    | "markNotificationOpened"
    | "markNotificationRead"
    | "notifications"
    | "notificationsLoading"
    | "notificationsOpen"
    | "setNotificationsOpen"
  > & {
    bottomUiInset: number;
    formatFeedTimestamp: (createdAt: string) => string;
    language: AppLanguage;
    openNotificationSpot: (notification: NotificationItem) => void;
    t: (typeof COPY)[AppLanguage];
    topUiInset: number;
  };

const PICTURE = 40;
const LIST_END_ROOM = 28;

// webapp/src/features/settings/NotificationsSheet.tsx on a phone: opening the
// panel marks everything read (useNotificationInbox), the rows that were
// waiting stay new until each is opened. Refresh and "Wyczyść wszystkie" sit
// in the header's "more" menu; touch has no per-row remove.
export function NotificationsSheet({ ctx }: { ctx: NotificationsSheetContext }) {
  const toast = useAppToast();
  if (!ctx.notificationsOpen) return null;
  const { language, notifications, t } = ctx;
  const copy = NOTIFICATIONS_COPY[language];
  const now = Date.now();
  const clearAll = () =>
    Alert.alert(copy.clearTitle, copy.clearMessage, [
      { text: t.cancel, style: "cancel" },
      {
        text: copy.clearConfirm,
        style: "destructive",
        onPress: () =>
          void ctx.clearNotifications().then((ok) => {
            if (!ok) toast(copy.failed);
          }),
      },
    ]);
  const moreItems: MenuItem[] = [
    { key: "refresh", label: copy.refresh, icon: "refresh", onPress: () => void ctx.loadNotifications() },
    ...(notifications.length
      ? [{ key: "clear", label: copy.clearAll, icon: "notification-clear-all" as const, tone: "danger" as const, onPress: clearAll }]
      : []),
  ];
  const openNotification = (item: NotificationItem) => {
    ctx.markNotificationOpened(item);
    const operatorTab = operatorTabFor(item.kind);
    if (!operatorTab) {
      ctx.openNotificationSpot(item);
      return;
    }
    void Linking.openURL(operatorPanelLink(operatorTab)).catch(() => undefined);
  };

  const renderItem = ({ item }: { item: NotificationItem }) => {
    const unread = looksUnread(item, ctx.freshNotificationIds);
    const glyph = notificationGlyph(item);
    const date = ctx.formatFeedTimestamp(item.createdAt);
    if (isModerationNotification(item)) {
      return (
        <ModerationNotice
          item={item}
          language={language}
          timestamp={date}
          icon={glyph ?? "incognito"}
          unread={unread}
          onExpand={() => ctx.markNotificationRead(item)}
          onOpenPost={() => openNotification(item)}
        />
      );
    }
    const headline = notificationHeadline(item, language, now);
    const caption = item.spot?.caption ?? null;
    return (
      <NotificationRow
        leading={
          glyph ? (
            <IconAvatar icon={glyph} size={PICTURE} />
          ) : (
            <Avatar
              uri={mediaUrlFor(copyOrOriginal(item.actorAvatar, item.actorAvatarSmallUrl))}
              name={item.actorName}
              size={PICTURE}
            />
          )
        }
        actor={headline.actor}
        kind={headline.kind}
        date={date}
        replyPreview={item.replyPreview}
        caption={caption}
        unread={unread}
        accessibilityLabel={[`${headline.actor} ${headline.kind}`.trim(), date, item.replyPreview, caption].filter(Boolean).join(", ")}
        onPress={() => openNotification(item)}
      />
    );
  };

  return (
    <Sheet label={t.notifications}>
      <View style={{ flex: 1, paddingTop: ctx.topUiInset }}>
        <SheetHeader nav={{ kind: "back", language, onPress: ctx.goBack }} title={t.notifications}>
          <MoreMenuButton label={POST_VIEW_COPY[language].more} items={moreItems} />
        </SheetHeader>
        <FlatList
          data={notifications}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: ctx.bottomUiInset + LIST_END_ROOM }}
          ListEmptyComponent={
            ctx.notificationsLoading ? (
              <RowSkeleton label={SHELL_COPY[language].loading} shape="row" />
            ) : (
              <EmptyState title={t.noNotifications} />
            )
          }
          renderItem={renderItem}
        />
      </View>
    </Sheet>
  );
}
