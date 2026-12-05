import React, { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";

import type { DirectMessage, ReactionEmoji } from "../../lib/api/messagesApi";
import { IconButton } from "../../ui/controls/IconButton";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { radius, space, type } from "../../ui/tokens/webTokens";
import { chatPalette } from "./chatColors";
import { myReaction, reactionChips, type ReactionsCopy } from "./messageReactions";
import type { MessagesCopy } from "./messagesCopy";
import { MessageText } from "./MessageText";
import { ReactionChips } from "./ReactionChips";
import { ReactionMenu, type MenuAction } from "./ReactionMenu";
import { useBubbleGestures } from "./useBubbleGestures";

const BUBBLE_MAX_WIDTH = "82%";
const META_ICON = 16;
const QUOTE_LINE = 2;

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

// webapp/src/features/messages/ChatMessageRow.tsx: one bubble with its
// reactions, time and the one action cluster: react, then delete for your own
// message or report for theirs.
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
  const { colors } = useUiTheme();
  const palette = chatPalette(colors);
  const mine = message.senderId === viewerId;
  const bubbleRef = useRef<View>(null);
  const [menu, setMenu] = useState<{ withAction: boolean } | null>(null);
  const chips = canReact ? reactionChips(message.reactions, viewerId, otherName, reactionsCopy) : [];
  const action: MenuAction = mine
    ? { label: copy.deleteMessage, icon: "trash-can-outline", danger: true, run: () => onDelete(message) }
    : { label: copy.reportMessage, icon: "alert-circle-outline", run: () => onReport(message) };
  const gestures = useBubbleGestures({
    enabled: canReact,
    onLongPress: () => setMenu({ withAction: true }),
    onDoubleTap: () => onReact(message, "heart"),
  });
  const corner = mine ? { borderBottomRightRadius: radius.sm } : { borderBottomLeftRadius: radius.sm };
  const reactions = <ReactionChips chips={chips} onToggle={(emoji) => onReact(message, emoji)} />;

  return (
    <View style={{ alignItems: mine ? "flex-end" : "flex-start", maxWidth: "100%" }}>
      <Pressable
        ref={bubbleRef}
        collapsable={false}
        accessibilityHint={canReact ? reactionsCopy.react : undefined}
        disabled={!gestures}
        {...gestures}
        style={{
          maxWidth: BUBBLE_MAX_WIDTH,
          paddingVertical: space[2],
          paddingHorizontal: space[3],
          borderRadius: radius.lg,
          ...corner,
          borderWidth: 1,
          borderColor: mine ? palette.myBubbleLine : palette.theirBubbleLine,
          backgroundColor: mine ? palette.myBubble : palette.theirBubble,
        }}
      >
        {message.spotCaption ? (
          <View
            style={{
              marginBottom: space[1],
              paddingLeft: space[2],
              borderLeftWidth: QUOTE_LINE,
              borderLeftColor: colors.accent,
            }}
          >
            <Text style={[type.caption, { color: colors.textTertiary }]}>{copy.aboutPost}</Text>
            <Text numberOfLines={1} style={[type.caption, { color: colors.textSecondary }]}>
              {message.spotCaption}
            </Text>
          </View>
        ) : null}
        <MessageText text={message.body} />
      </Pressable>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[1], paddingHorizontal: space[1] }}>
        {mine ? null : reactions}
        <Text style={[type.caption, { color: colors.textTertiary }]}>{time}</Text>
        {canReact ? (
          <IconButton
            icon="emoticon-plus-outline"
            size={META_ICON}
            tone="tertiary"
            label={reactionsCopy.react}
            onPress={() => setMenu((open) => (open ? null : { withAction: false }))}
          />
        ) : null}
        <IconButton icon={action.icon} size={META_ICON} tone="tertiary" label={action.label} onPress={action.run} />
        {mine ? reactions : null}
      </View>
      {menu ? (
        <ReactionMenu
          anchor={bubbleRef}
          alignEnd={mine}
          copy={reactionsCopy}
          current={myReaction(message, viewerId)}
          action={menu.withAction ? action : null}
          onPick={(emoji) => onReact(message, emoji)}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </View>
  );
}
