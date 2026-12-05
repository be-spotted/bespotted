import React from "react";
import { Pressable, Text, View } from "react-native";

import { Avatar } from "../../ui/lists/Avatar";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { space, type } from "../../ui/tokens/webTokens";
import { chatPalette } from "./chatColors";

const PICTURE = 40;
const DOT = 8;

// webapp/src/styles/notifications.css .notification-row as a chat row: the
// picture, the name with the date on the right and an accent dot while
// unread, then one line of the last message. The date never shrinks; the
// name takes the ellipsis.
export function ConversationRow({
  name,
  avatarUri,
  date,
  preview,
  unread,
  unreadLabel,
  onOpen,
}: {
  name: string;
  avatarUri: string | null;
  date: string;
  preview: string;
  unread: boolean;
  unreadLabel: string;
  onOpen: () => void;
}) {
  const { colors } = useUiTheme();
  const palette = chatPalette(colors);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, unread ? unreadLabel : null, date, preview].filter(Boolean).join(", ")}
      onPress={onOpen}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space[3],
        paddingVertical: space[3],
        paddingHorizontal: space[4],
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        backgroundColor: pressed ? colors.surfaceHover : unread ? palette.unreadRow : "transparent",
      })}
    >
      <Avatar uri={avatarUri} name={name} size={PICTURE} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text
            numberOfLines={1}
            style={[type.body, { flexShrink: 1, color: colors.textPrimary, fontWeight: unread ? "700" : "400" }]}
          >
            {name}
          </Text>
          <Text style={[type.caption, { marginLeft: "auto", paddingLeft: space[2], color: colors.textTertiary }]}>
            {date}
          </Text>
          {unread ? <View style={{ width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.accent }} /> : null}
        </View>
        <Text numberOfLines={1} style={[type.body, { color: colors.textPrimary }]}>
          {preview}
        </Text>
      </View>
    </Pressable>
  );
}
