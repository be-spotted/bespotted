import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { MESSAGE_MAX_LENGTH, type ChatPerson } from "@shared/features/messages/messageLogic";
import { REACTIONS_COPY } from "@shared/features/messages/messageReactions";

import { ProfileAvatar } from "../../ui/Avatar";
import { Button } from "../../ui/controls";
import { EmptyState } from "../../ui/EmptyState";
import { HeaderPerson } from "../../ui/HeaderPerson";
import { RowSkeleton } from "../../ui/RowSkeleton";
import { SheetHeader } from "../../ui/Sheet";
import { mediaUrlFor } from "../../lib/media";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { copyOrOriginal } from "@shared/lib/imageSizes";
import { ChatMessageRow } from "./ChatMessageRow";

// A phone keyboard needs Enter for a new line and must not open by itself:
// it would push the header off screen.
const touchScreen = () => window.matchMedia?.("(pointer: coarse)").matches ?? false;

// One conversation: who it is with, the messages, and what the viewer may do
// next (write, wait, or answer a request).
export function ChatView({ ctx, person }: { ctx: MapCtx; person: ChatPerson }) {
  const copy = ctx.messagesCopy;
  const reactionsCopy = REACTIONS_COPY[ctx.language];
  const messages = ctx.chatMessages;
  const mode = ctx.chatMode;
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const newestId = messages[messages.length - 1]?.id;
  // A new message, mine or theirs, is always brought into view.
  useLayoutEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [newestId, mode]);
  // The keyboard makes the list shorter: its end stays in view if it was.
  useEffect(() => {
    const node = scrollRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    let atEnd = true;
    const onScroll = () => {
      atEnd = node.scrollHeight - node.scrollTop - node.clientHeight < 24;
    };
    const observer = new ResizeObserver(() => {
      if (atEnd) node.scrollTop = node.scrollHeight;
    });
    node.addEventListener("scroll", onScroll, { passive: true });
    observer.observe(node);
    return () => {
      node.removeEventListener("scroll", onScroll);
      observer.disconnect();
    };
  }, []);
  const canWrite = mode === "open" || mode === "first";
  // Read out a message that arrives while the chat is open, not the ones that
  // were already there when it opened.
  const newest = messages[messages.length - 1];
  const lastSeenId = useRef<string | undefined>(undefined);
  const [announced, setAnnounced] = useState("");
  useEffect(() => {
    const previous = lastSeenId.current;
    lastSeenId.current = newest?.id;
    if (previous && newest && newest.id !== previous && newest.senderId !== ctx.currentUserId) {
      setAnnounced(newest.body);
    }
  }, [ctx.currentUserId, newest]);
  useEffect(() => {
    if (canWrite && !touchScreen()) inputRef.current?.focus();
  }, [canWrite, person.userId]);
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight + input.offsetHeight - input.clientHeight}px`;
  }, [ctx.messageDraft, canWrite]);

  const send = () => void ctx.sendMessage();
  const enterSends = !touchScreen();
  return (
    <>
      <SheetHeader
        nav={{ kind: "back", language: ctx.language, onClick: ctx.closeChat }}
        center={
          <HeaderPerson
            picture={<ProfileAvatar avatarUri={mediaUrlFor(copyOrOriginal(person.avatarUrl, person.avatarSmallUrl))} name={person.displayName} size={40} />}
            name={person.displayName}
            handle={person.handle ? `@${person.handle.replace(/^@/, "")}` : null}
            open={{ label: copy.openProfile, onOpen: () => void ctx.openProfile(person.userId) }}
          />
        }
      />
      <div className="sheet-scroll chat-scroll" ref={scrollRef}>
        {ctx.hasOlderMessages ? (
          <div className="chat-older">
            <Button
              compact
              loading={ctx.olderLoading}
              disabled={ctx.olderLoading}
              onClick={() => void ctx.loadOlderMessages()}
            >
              {copy.older}
            </Button>
          </div>
        ) : null}
        {ctx.chatLoading && !messages.length ? (
          <RowSkeleton label={copy.loading} shape="bubble" />
        ) : !messages.length ? (
          mode === "unavailable" ? null : (
            <EmptyState title={copy.emptyChat} />
          )
        ) : (
          <ol className="chat-list">
            {messages.map((message) => (
              <ChatMessageRow
                key={message.id}
                message={message}
                viewerId={ctx.currentUserId}
                otherName={person.displayName}
                copy={copy}
                reactionsCopy={reactionsCopy}
                time={ctx.formatFeedTimestamp(message.createdAt)}
                canReact={ctx.reactionsAvailable}
                onReact={(item, emoji) => void ctx.reactToMessage(item, emoji)}
                onDelete={ctx.confirmDeleteMessage}
                onReport={ctx.askMessageReport}
              />
            ))}
          </ol>
        )}
      </div>
      <p className="visually-hidden" aria-live="polite">
        {announced ? `${copy.newMessage}: ${announced}` : ""}
      </p>
      {mode === "request" ? (
        <div className="chat-notice">
          <p className="md-body-medium">
            <strong>{person.displayName}</strong> {copy.requestNotice}
          </p>
          <div className="chat-notice-actions">
            <Button mode="outlined" onClick={ctx.declineRequest}>
              {copy.decline}
            </Button>
            <Button mode="contained" onClick={() => void ctx.acceptRequest()}>
              {copy.accept}
            </Button>
          </div>
        </div>
      ) : mode === "pending" || mode === "closed" || mode === "unavailable" ? (
        <p className="chat-notice md-body-medium" role="status">
          {mode === "pending"
            ? copy.pendingNotice
            : mode === "closed"
              ? copy.closedNotice
              : copy.unavailableNotice}
        </p>
      ) : canWrite ? (
        <>
          {ctx.chatSpot ? (
            <div className="reply-target-bar chat-target-bar">
              <div className="reply-target-text">
                <span className="md-label-small muted">{copy.aboutPost}</span>
                <span className="md-label-large one-line">{ctx.chatSpot.caption}</span>
              </div>
              <Button compact onClick={() => ctx.setChatSpot(null)}>
                {ctx.t.cancel}
              </Button>
            </div>
          ) : null}
          {mode === "first" ? <p className="chat-hint md-body-small muted">{copy.firstHint}</p> : null}
          <form
            className="reply-composer"
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
            onPointerDown={(event) => {
              // Pressing Send keeps the keyboard open for the next message.
              if ((event.target as Element).closest("button")) event.preventDefault();
            }}
          >
            <textarea
              ref={inputRef}
              rows={1}
              enterKeyHint={enterSends ? "send" : "enter"}
              className="md-text-input reply-input md-body-large"
              placeholder={copy.placeholder}
              aria-label={copy.placeholder}
              value={ctx.messageDraft}
              maxLength={MESSAGE_MAX_LENGTH}
              onChange={(event) => ctx.setMessageDraft(event.target.value)}
              onKeyDown={(event) => {
                if (!enterSends || event.key !== "Enter" || event.shiftKey) return;
                if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
                event.preventDefault();
                send();
              }}
            />
            <Button
              type="submit"
              mode="contained"
              compact
              loading={ctx.messageSending}
              disabled={!ctx.messageDraft.trim() || ctx.messageSending}
            >
              {copy.send}
            </Button>
          </form>
        </>
      ) : null}
    </>
  );
}
