import React, { useEffect, useMemo, useRef } from "react";
import { AccessibilityInfo, FlatList, Platform, View } from "react-native";

import type { DirectMessage } from "../../lib/api/messagesApi";
import { copyOrOriginal } from "../../lib/imageSizes";
import { mediaUrlFor } from "../../lib/media";
import { Button } from "../../ui/controls/Button";
import { ImeKeyboardAvoidingView } from "../../ui/ImeKeyboardAvoidingView";
import { EmptyState } from "../../ui/lists/EmptyState";
import { RowSkeleton } from "../../ui/lists/Skeleton";
import { SheetHeader } from "../../ui/overlays/Sheet";
import { space } from "../../ui/tokens/webTokens";
import { ChatFooter } from "./ChatFooter";
import { ChatHeaderPerson } from "./ChatHeaderPerson";
import { ChatMessageRow } from "./ChatMessageRow";
import type { ChatPerson } from "./messageLogic";
import { REACTIONS_COPY } from "./messageReactions";
import type { MessagesSheetContext } from "./MessagesSheet";

// webapp/src/features/messages/ChatView.tsx: who the chat is with, the
// messages, and what the viewer may do next (write, wait, or answer a request).
export function ChatScreen({ ctx, person }: { ctx: MessagesSheetContext; person: ChatPerson }) {
  const copy = ctx.messagesCopy;
  const reactionsCopy = REACTIONS_COPY[ctx.language];
  const mode = ctx.chatMode;
  const messages = ctx.chatMessages;
  // Newest first in an inverted list: it opens at the newest message and
  // stays there when the keyboard changes the height, and older pages join at
  // the far end without moving what is on screen.
  const newestFirst = useMemo(() => [...messages].reverse(), [messages]);
  const listRef = useRef<FlatList<DirectMessage>>(null);
  const send = () => void ctx.sendMessage().then(() => listRef.current?.scrollToOffset({ offset: 0 }));

  // Read out a message that arrives while the chat is open, not the ones that
  // were already there when it opened.
  const newest = messages[messages.length - 1];
  const lastSeenId = useRef<string | undefined>(undefined);
  useEffect(() => {
    const previous = lastSeenId.current;
    lastSeenId.current = newest?.id;
    if (previous && newest && newest.id !== previous && newest.senderId !== ctx.currentUserId) {
      AccessibilityInfo.announceForAccessibility(`${copy.newMessage}: ${newest.body}`);
    }
  }, [copy.newMessage, ctx.currentUserId, newest]);

  const handle = person.handle ? `@${person.handle.replace(/^@/, "")}` : null;
  return (
    <ImeKeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "android" ? "height" : "padding"}>
      <View style={{ flex: 1, paddingTop: ctx.topUiInset }}>
        <SheetHeader
          nav={{ kind: "back", language: ctx.language, onPress: ctx.goBack }}
          center={
            <ChatHeaderPerson
              name={person.displayName}
              handle={handle}
              avatarUri={mediaUrlFor(copyOrOriginal(person.avatarUrl, person.avatarSmallUrl))}
              openLabel={copy.openProfile}
              onOpen={() => {
                // The profile sits under this layer, so the layer steps aside.
                ctx.closeMessages();
                void ctx.openProfile(person.userId);
              }}
            />
          }
        />
        {ctx.chatLoading && !messages.length ? (
          <View style={{ flex: 1 }}>
            <RowSkeleton label={copy.loading} shape="bubble" />
          </View>
        ) : !messages.length ? (
          <View style={{ flex: 1, justifyContent: "flex-end" }}>
            {mode === "unavailable" ? null : <EmptyState title={copy.emptyChat} />}
          </View>
        ) : (
          <FlatList
            ref={listRef}
            inverted
            data={newestFirst}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingVertical: space[3], paddingHorizontal: space[4], gap: space[2] }}
            ListFooterComponent={
              ctx.hasOlderMessages ? (
                <View style={{ alignItems: "center", paddingVertical: space[2] }}>
                  <Button
                    size="compact"
                    label={copy.older}
                    loading={ctx.olderLoading}
                    disabled={ctx.olderLoading}
                    onPress={() => void ctx.loadOlderMessages()}
                  />
                </View>
              ) : null
            }
            renderItem={({ item }) => (
              <ChatMessageRow
                message={item}
                viewerId={ctx.currentUserId}
                otherName={person.displayName}
                copy={copy}
                reactionsCopy={reactionsCopy}
                time={ctx.formatFeedTimestamp(item.createdAt)}
                canReact={ctx.reactionsAvailable}
                onReact={(message, emoji) => void ctx.reactToMessage(message, emoji)}
                onDelete={ctx.confirmDeleteMessage}
                onReport={ctx.askMessageReport}
              />
            )}
          />
        )}
        <ChatFooter
          mode={mode}
          personName={person.displayName}
          copy={copy}
          cancelLabel={ctx.t.cancel}
          bottomInset={ctx.bottomUiInset}
          draft={ctx.messageDraft}
          sending={ctx.messageSending}
          quote={ctx.chatSpot}
          onDraft={ctx.setMessageDraft}
          onSend={send}
          onDropQuote={() => ctx.setChatSpot(null)}
          onAccept={() => void ctx.acceptRequest()}
          onDecline={ctx.declineRequest}
        />
      </View>
    </ImeKeyboardAvoidingView>
  );
}
