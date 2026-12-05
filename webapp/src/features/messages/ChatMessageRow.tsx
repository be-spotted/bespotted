import { mdiEmoticonPlusOutline } from "@mdi/js";
import { useCallback, useRef, useState } from "react";

import { myReaction, reactionChips, REACTION_GLYPHS, type ReactionsCopy } from "@shared/features/messages/messageReactions";
import type { MessagesCopy } from "@shared/features/messages/messagesCopy";
import type { DirectMessage, ReactionEmoji } from "@shared/lib/api/messagesApi";

import { IconButton } from "../../ui/controls";
import { LinkedText } from "../spots/LinkedText";
import { ACTION_ICONS } from "../spots/actions/actionIcons";
import { ReactionMenu, type MenuAction } from "./ReactionMenu";
import { useBubbleGestures } from "./useBubbleGestures";

type ChatMessageRowProps = {
  message: DirectMessage;
  viewerId: string;
  otherName: string;
  copy: MessagesCopy;
  reactionsCopy: ReactionsCopy;
  time: string;
  canReact: boolean;
  onReact: (message: DirectMessage, emoji: ReactionEmoji) => void;
  onDelete: (message: DirectMessage) => void;
  onReport: (message: DirectMessage) => void;
};

type MenuState = { withAction: boolean; takeFocus: boolean } | null;

// One bubble with its reactions, time and the one action cluster: react, then
// delete for your own message or report for theirs.
export function ChatMessageRow({
  message,
  viewerId,
  otherName,
  copy,
  reactionsCopy,
  time,
  canReact,
  onReact,
  onDelete,
  onReport,
}: ChatMessageRowProps) {
  const mine = message.senderId === viewerId;
  const bubbleRef = useRef<HTMLDivElement>(null);
  const reactRef = useRef<HTMLSpanElement>(null);
  const [menu, setMenu] = useState<MenuState>(null);
  const chips = canReact ? reactionChips(message.reactions, viewerId, otherName, reactionsCopy) : [];
  const action: MenuAction = mine
    ? { label: copy.deleteMessage, icon: ACTION_ICONS.delete, danger: true, run: () => onDelete(message) }
    : { label: copy.reportMessage, icon: ACTION_ICONS.report, run: () => onReport(message) };
  const gestures = useBubbleGestures({
    enabled: canReact,
    onLongPress: () => setMenu({ withAction: true, takeFocus: false }),
    onDoubleTap: () => onReact(message, "heart"),
  });
  const closeMenu = useCallback((refocus: boolean) => {
    setMenu(null);
    if (refocus) reactRef.current?.querySelector("button")?.focus();
  }, []);

  return (
    <li className={`chat-row${mine ? " mine" : ""}${canReact ? " reactable" : ""}`}>
      <div className="chat-bubble" ref={bubbleRef} {...gestures}>
        {message.spotCaption ? (
          <span className="chat-quote">
            <span className="chat-quote-label">{copy.aboutPost}</span>
            <span className="one-line">{message.spotCaption}</span>
          </span>
        ) : null}
        <p className="chat-text">
          <LinkedText text={message.body} />
        </p>
      </div>
      <div className="chat-meta">
        {chips.length ? (
          <span className="chat-reactions">
            {chips.map((chip) => {
              const glyph = (
                <>
                  <span aria-hidden="true">{REACTION_GLYPHS[chip.emoji]}</span>
                  {chip.count > 1 ? <span className="chat-reaction-count" aria-hidden="true">{chip.count}</span> : null}
                </>
              );
              return chip.mine ? (
                <button
                  key={chip.emoji}
                  type="button"
                  className="chat-reaction mine"
                  aria-label={chip.label}
                  title={chip.label}
                  onClick={() => onReact(message, chip.emoji)}
                >
                  {glyph}
                </button>
              ) : (
                <span key={chip.emoji} className="chat-reaction" role="img" aria-label={chip.label} title={chip.label}>
                  {glyph}
                </span>
              );
            })}
          </span>
        ) : null}
        <span>{time}</span>
        {canReact ? (
          <span ref={reactRef} className="chat-react">
            <IconButton
              icon={mdiEmoticonPlusOutline}
              size={16}
              className="chat-action"
              label={reactionsCopy.react}
              onClick={() => setMenu((open) => (open ? null : { withAction: false, takeFocus: true }))}
            />
          </span>
        ) : null}
        <IconButton
          icon={action.icon}
          size={16}
          className="chat-action"
          label={action.label}
          onClick={action.run}
        />
      </div>
      {menu ? (
        <ReactionMenu
          anchor={bubbleRef}
          trigger={reactRef}
          alignEnd={mine}
          takeFocus={menu.takeFocus}
          copy={reactionsCopy}
          current={myReaction(message, viewerId)}
          action={menu.withAction ? action : null}
          onPick={(emoji) => onReact(message, emoji)}
          onClose={closeMenu}
        />
      ) : null}
    </li>
  );
}
