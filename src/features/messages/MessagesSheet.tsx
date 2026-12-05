import React from "react";
import { FlatList, View } from "react-native";

import type { AppLanguage } from "../../app/types";
import type { COPY } from "../../i18n/copy";
import { POST_VIEW_COPY } from "../../i18n/postViewCopy";
import type { DirectMessage } from "../../lib/api/messagesApi";
import { copyOrOriginal } from "../../lib/imageSizes";
import { mediaUrlFor } from "../../lib/media";
import { EmptyState } from "../../ui/lists/EmptyState";
import { RowSkeleton } from "../../ui/lists/Skeleton";
import { Tabs, type TabItem } from "../../ui/lists/Tabs";
import { MoreMenuButton } from "../../ui/overlays/Menu";
import { Sheet, SheetHeader } from "../../ui/overlays/Sheet";
import type { GoBackContext } from "../map/navigation/useLayerBack";
import { ChatScreen } from "./ChatScreen";
import { ConversationRow } from "./ConversationRow";
import { previewText } from "./messageLogic";
import type { MessagesTab, useMessages } from "./useMessages";

export type MessagesSheetContext = GoBackContext & ReturnType<typeof useMessages> & {
  askMessageReport: (message: DirectMessage) => void;
  bottomUiInset: number;
  currentUserId: string;
  formatFeedTimestamp: (createdAt: string) => string;
  language: AppLanguage;
  openProfile: (userId: string) => void | Promise<void>;
  t: (typeof COPY)[AppLanguage];
  topUiInset: number;
};

const LIST_END_ROOM = 28;

// webapp/src/features/messages/MessagesSheet.tsx: private messages as a
// full-screen layer, the two lists or one chat.
export function MessagesSheet({ ctx }: { ctx: MessagesSheetContext }) {
  if (!ctx.messagesOpen) return null;
  const copy = ctx.messagesCopy;
  if (ctx.chatPerson) {
    return (
      <Sheet label={`${copy.title}: ${ctx.chatPerson.displayName}`}>
        <ChatScreen ctx={ctx} person={ctx.chatPerson} />
      </Sheet>
    );
  }
  const requests = ctx.messageRequestsCount;
  const tabs: TabItem<MessagesTab>[] = [
    { key: "inbox", label: copy.inbox },
    { key: "requests", label: requests > 0 ? `${copy.requests} (${requests})` : copy.requests },
  ];
  const refresh = () => void ctx.refreshConversations();
  return (
    <Sheet label={copy.title}>
      <View style={{ flex: 1, paddingTop: ctx.topUiInset }}>
        <SheetHeader bordered={false} nav={{ kind: "back", language: ctx.language, onPress: ctx.goBack }} title={copy.title}>
          {/* Refresh is rare (the list keeps itself current), so it sits in
              "more", as in Powiadomienia, not as a header icon. */}
          <MoreMenuButton label={POST_VIEW_COPY[ctx.language].more} items={[{ key: "refresh", label: copy.refresh, icon: "refresh", onPress: refresh }]} />
        </SheetHeader>
        <Tabs tabs={tabs} current={ctx.messagesTab} label={copy.title} onSelect={ctx.setMessagesTab} />
        <FlatList
          data={ctx.conversations}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: ctx.bottomUiInset + LIST_END_ROOM }}
          ListEmptyComponent={
            ctx.conversationsLoading ? (
              <RowSkeleton label={copy.loading} shape="row" />
            ) : ctx.conversationsFailed ? (
              <EmptyState title={copy.loadFailed} error action={{ label: copy.retry, onPress: refresh }} />
            ) : (
              <EmptyState title={ctx.messagesTab === "requests" ? copy.emptyRequests : copy.emptyInbox} />
            )
          }
          renderItem={({ item }) => (
            <ConversationRow
              name={item.otherDisplayName}
              avatarUri={mediaUrlFor(copyOrOriginal(item.otherAvatarUrl, item.otherAvatarSmallUrl))}
              date={ctx.formatFeedTimestamp(item.lastMessageAt)}
              preview={previewText(item, ctx.currentUserId, copy.you)}
              unread={item.unreadCount > 0}
              unreadLabel={copy.newMessage}
              onOpen={() => ctx.openConversation(item)}
            />
          )}
        />
      </View>
    </Sheet>
  );
}
