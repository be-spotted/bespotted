import { mdiRefresh } from "@mdi/js";

import { previewText } from "@shared/features/messages/messageLogic";
import { POST_VIEW_COPY } from "@shared/i18n/postViewCopy";
import type { MessagesTab } from "@shared/features/messages/useMessages";

import { ProfileAvatar } from "../../ui/Avatar";
import { MoreMenuButton } from "../../ui/Menu";
import { EmptyState } from "../../ui/EmptyState";
import { RowSkeleton } from "../../ui/RowSkeleton";
import { Sheet, SheetHeader } from "../../ui/Sheet";
import { Tabs } from "../../ui/Tabs";
import { useKeyboardFrame } from "../../ui/useKeyboardFrame";
import { mediaUrlFor } from "../../lib/media";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { ChatView } from "./ChatView";
import { copyOrOriginal } from "@shared/lib/imageSizes";
import type { ChatPerson } from "@shared/features/messages/messageLogic";

// One chat. With the keyboard up it keeps to the part of the screen above it,
// so the header with Back and the person's name stays in view.
function ChatSheet({ ctx, person }: { ctx: MapCtx; person: ChatPerson }) {
  const frame = useKeyboardFrame();
  return (
    <Sheet label={`${ctx.messagesCopy.title}: ${person.displayName}`} className="chat-sheet" style={frame}>
      <ChatView ctx={ctx} person={person} />
    </Sheet>
  );
}

// Private messages in the right panel: the list of conversations, or one chat.
export function MessagesSheet({ ctx }: { ctx: MapCtx }) {
  if (!ctx.messagesOpen) return null;
  const copy = ctx.messagesCopy;
  if (ctx.chatPerson) return <ChatSheet ctx={ctx} person={ctx.chatPerson} />;
  const requests = ctx.messageRequestsCount;
  const tabs: Array<{ key: MessagesTab; label: string }> = [
    { key: "inbox", label: copy.inbox },
    { key: "requests", label: requests > 0 ? `${copy.requests} (${requests})` : copy.requests },
  ];
  const rows = ctx.conversations;
  return (
    <Sheet label={copy.title}>
      <SheetHeader
        bordered={false}
        nav={{
          kind: "back",
          language: ctx.language,
          onClick: () => ctx.navigateBack(ctx.closeMessages),
        }}
        title={copy.title}
      >
        {/* Refresh is rare (the list keeps itself current), so it sits in
            "more", as in Powiadomienia, not as a header icon. */}
        <MoreMenuButton
          label={POST_VIEW_COPY[ctx.language].more}
          items={[{ key: "refresh", label: copy.refresh, icon: mdiRefresh, run: () => void ctx.refreshConversations() }]}
        />
      </SheetHeader>
      <Tabs tabs={tabs} current={ctx.messagesTab} label={copy.title} onSelect={ctx.setMessagesTab} />
      <div className="sheet-scroll">
        {rows.length ? (
          rows.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`notification-row${item.unreadCount > 0 ? " unread" : ""}`}
              onClick={() => ctx.openConversation(item)}
            >
              <ProfileAvatar
                avatarUri={mediaUrlFor(copyOrOriginal(item.otherAvatarUrl, item.otherAvatarSmallUrl))}
                name={item.otherDisplayName}
                size={40}
              />
              <span className="notification-text">
                <span className="notification-title">
                  <span className="notification-actor">{item.otherDisplayName}</span>
                  <span className="notification-date">{ctx.formatFeedTimestamp(item.lastMessageAt)}</span>
                  {item.unreadCount > 0 ? (
                    <span className="notification-unread" aria-hidden="true" />
                  ) : null}
                </span>
                <span className="notification-caption">
                  {previewText(item, ctx.currentUserId, copy.you)}
                </span>
              </span>
            </button>
          ))
        ) : ctx.conversationsLoading ? (
          <RowSkeleton label={copy.loading} shape="row" />
        ) : ctx.conversationsFailed ? (
          <EmptyState title={copy.loadFailed} error action={{ label: copy.retry, onClick: ctx.refreshConversations }} />
        ) : (
          <EmptyState title={ctx.messagesTab === "requests" ? copy.emptyRequests : copy.emptyInbox} />
        )}
      </div>
    </Sheet>
  );
}
