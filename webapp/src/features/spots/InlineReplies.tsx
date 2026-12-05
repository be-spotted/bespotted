import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { mdiSend } from "@mdi/js";

import type { ReplyThreadItem } from "@shared/app/types";
import { REPLY_MAX_LENGTH } from "@shared/features/map/replies/replyLogic";
import { MENTION_COPY } from "@shared/i18n/mentionCopy";
import { POST_VIEW_COPY } from "@shared/i18n/postViewCopy";
import { withinLimit } from "@shared/lib/text";
import { ProfileAvatar } from "../../ui/Avatar";
import { Button } from "../../ui/controls";
import { EmptyState } from "../../ui/EmptyState";
import { MdiIcon } from "../../ui/MdiIcon";
import { RowSkeleton } from "../../ui/RowSkeleton";
import { mediaUrlFor } from "../../lib/media";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { MentionSuggestions } from "./MentionSuggestions";
import { ReplyRow, type ReplyThreadPlace } from "./ReplyRow";
import { useMentionAutocomplete } from "./useMentionAutocomplete";

const threadPlace = (item: ReplyThreadItem, next: ReplyThreadItem | undefined): ReplyThreadPlace => {
  const nextIsAnswer = !!next && next.depth > 0;
  if (item.depth === 0) return nextIsAnswer ? "parent" : "single";
  return nextIsAnswer ? "child" : "last";
};

export function InlineRepliesSection({ ctx }: { ctx: MapCtx }) {
  const { t, threadedReplies, replyTarget, editingReply } = ctx;
  const bar = editingReply
    ? { label: ctx.replyCopy.editing, text: editingReply.body, close: ctx.cancelReplyEdit }
    : replyTarget
      ? {
          label: t.replyTo,
          text: `${replyTarget.authorName}: ${replyTarget.body}`,
          close: () => ctx.setReplyTarget(null),
        }
      : null;
  return (
    <section className="inline-replies" aria-label={t.replies}>
      {bar ? (
        <div className="reply-target-bar">
          <div className="reply-target-text">
            <span className="md-label-small muted">{bar.label}</span>
            <span className="md-label-large one-line">{bar.text}</span>
          </div>
          <Button compact onClick={bar.close}>
            {t.cancel}
          </Button>
        </div>
      ) : null}
      {ctx.repliesLoading && threadedReplies.length === 0 ? (
        <RowSkeleton label={t.repliesLoading} shape="reply" rows={3} />
      ) : threadedReplies.length === 0 ? (
        <EmptyState title={POST_VIEW_COPY[ctx.language].noReplies} className="inline-replies-empty" />
      ) : (
        threadedReplies.map((item, index) => (
          <ReplyRow key={item.id} ctx={ctx} item={item} place={threadPlace(item, threadedReplies[index + 1])} />
        ))
      )}
      {!ctx.repliesLoading && ctx.replyPagination.hasMore && threadedReplies.length > 0 ? (
        <div className="inline-replies-more">
          <Button
            loading={ctx.repliesLoadingMore}
            disabled={ctx.repliesLoadingMore}
            onClick={ctx.loadMoreReplies}
          >
            {t.loadMore}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

export function InlineReplyComposer({ ctx }: { ctx: MapCtx }) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const { t, replyTarget, replyBody, editingReply } = ctx;
  const sendLabel = editingReply ? ctx.replyCopy.save : t.reply;
  const setBody = (next: string) => ctx.setReplyBody(withinLimit(next, replyBody, REPLY_MAX_LENGTH));
  const mentions = useMentionAutocomplete({
    source: ctx,
    value: replyBody,
    onChange: setBody,
    fieldRef: inputRef,
    listId,
  });
  useEffect(() => {
    if (replyTarget || editingReply) inputRef.current?.focus();
  }, [replyTarget, editingReply]);
  // Grows with the text so a long reply stays readable while it is typed.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight + input.offsetHeight - input.clientHeight}px`;
  }, [replyBody, ctx.replying, ctx.readOnlyGuest]);
  if (!ctx.replying) return null;
  // A guest gets the field's own shape, which opens the sign-in prompt.
  if (ctx.readOnlyGuest) {
    return (
      <div className="reply-composer">
        <button
          type="button"
          className="md-text-input reply-input reply-input-guest md-body-large"
          onClick={() => ctx.requireAuth("reply")}
        >
          {t.writeReply}
        </button>
      </div>
    );
  }
  const send = () => void ctx.sendReply();
  // Replies are always signed, also under an anonymous post: say so there.
  const signedNote = ctx.selected?.isAnonymous ? POST_VIEW_COPY[ctx.language].replyAs(ctx.profileDisplayName.trim() || ctx.userName) : null;
  return (
    <form
      className="reply-composer"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      {signedNote ? <p className="reply-identity">{signedNote}</p> : null}
      <ProfileAvatar avatarUri={mediaUrlFor(ctx.effectiveUserAvatarSmall)} name={ctx.userName} size={36} />
      <MentionSuggestions
        autocomplete={mentions}
        id={listId}
        label={MENTION_COPY[ctx.language].list}
        placement="above"
      />
      <textarea
        ref={inputRef}
        rows={1}
        enterKeyHint="send"
        {...mentions.fieldProps}
        role="combobox"
        aria-expanded={mentions.open}
        className="md-text-input reply-input md-body-large"
        placeholder={replyTarget ? `${t.reply}: ${replyTarget.authorName}` : t.writeReply}
        aria-label={t.writeReply}
        value={replyBody}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          // The suggestion list takes Enter, Tab, arrows and Escape while it is open.
          mentions.fieldProps.onKeyDown(event);
          if (event.defaultPrevented) return;
          if (event.key !== "Enter" || event.shiftKey) return;
          if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
          event.preventDefault();
          send();
        }}
      />
      <Button
        type="submit"
        mode="contained"
        compact
        className="reply-send"
        loading={ctx.replySending}
        disabled={!replyBody.trim() || ctx.replySending}
        ariaLabel={sendLabel}
      >
        <span className="reply-send-label">{sendLabel}</span>
        <span className="reply-send-icon" aria-hidden="true">
          <MdiIcon path={mdiSend} size={20} />
        </span>
      </Button>
    </form>
  );
}
