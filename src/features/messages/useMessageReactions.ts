import { useMemo, useRef, useState } from "react";

import type { BespottedApi } from "../../lib/api/client";
import type { DirectMessage, MessageReaction, ReactionEmoji } from "../../lib/api/messagesApi";
import { reactionsSupported, toggledReactions } from "./messageReactions";

type ReactionsInput = {
  api: BespottedApi;
  currentUserId: string;
  enabled: boolean;
  messages: DirectMessage[];
  onFailed: () => void;
  store: (messageId: string, reactions: MessageReaction[]) => void;
};

type InFlight = Readonly<Record<string, MessageReaction[]>>;

// Reactions of the open chat. A tap shows at once; while the server is asked,
// that message keeps the new reactions even if a poll brings the old ones.
// A refusal puts the last confirmed reactions back.
export function useMessageReactions({
  api,
  currentUserId,
  enabled,
  messages,
  onFailed,
  store,
}: ReactionsInput) {
  const [inFlight, setInFlight] = useState<InFlight>({});
  // Only the newest tap on a message settles it: an older answer is stale.
  const latest = useRef(new Map<string, number>());
  const taps = useRef(0);

  const shown = useMemo(
    () =>
      Object.keys(inFlight).length
        ? messages.map((message) =>
            inFlight[message.id] ? { ...message, reactions: inFlight[message.id] } : message,
          )
        : messages,
    [inFlight, messages],
  );
  const supported = enabled && reactionsSupported(messages);

  const settle = (messageId: string, turn: number, reactions?: MessageReaction[]) => {
    if (latest.current.get(messageId) !== turn) return;
    latest.current.delete(messageId);
    if (reactions) store(messageId, reactions);
    setInFlight(({ [messageId]: _settled, ...rest }) => rest);
  };

  const react = async (message: DirectMessage, emoji: ReactionEmoji) => {
    if (!supported) return;
    const current = shown.find((item) => item.id === message.id)?.reactions ?? [];
    const next = toggledReactions(current, currentUserId, emoji);
    const removing = !next.some((reaction) => reaction.userId === currentUserId);
    taps.current += 1;
    const turn = taps.current;
    latest.current.set(message.id, turn);
    setInFlight((pending) => ({ ...pending, [message.id]: next }));
    try {
      const result = removing
        ? await api.messages.unreact(message.id)
        : await api.messages.react(message.id, emoji);
      settle(message.id, turn, result.reactions);
    } catch {
      if (latest.current.get(message.id) === turn) onFailed();
      settle(message.id, turn);
    }
  };

  return { messages: shown, react, supported };
}
