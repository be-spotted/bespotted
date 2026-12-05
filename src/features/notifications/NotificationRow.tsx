import React from "react";
import { Pressable, Text, View } from "react-native";

import { useUiTheme } from "../../ui/theme/UiTheme";
import { space, type } from "../../ui/tokens/webTokens";
import { mixColor } from "../messages/chatColors";

const DOT = 8;
const UNREAD_TINT = 0.06;

// webapp/src/styles/notifications.css .notification-row: the picture, the
// title (600, 700 while new) with the kind in muted text, the date on the right and the dot
// while new, then the text. Title and text each wrap between words to at most
// two lines; open (a notice's details) they show whole.
export function NotificationRow({
  leading,
  actor,
  kind,
  date,
  replyPreview,
  caption,
  unread,
  strongCaption = unread,
  open = false,
  divider = true,
  accessibilityLabel,
  onPress,
}: {
  leading: React.ReactNode;
  actor: string;
  kind: string;
  date: string;
  replyPreview?: string | null;
  caption: string | null;
  unread: boolean;
  // A new notification's text reads in the primary colour; a notice's stays
  // muted under its title (notifications.css .notification-row.unread).
  strongCaption?: boolean;
  open?: boolean;
  divider?: boolean;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const { colors } = useUiTheme();
  const lines = open ? undefined : 2;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={open ? { expanded: true } : undefined}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space[3],
        paddingVertical: space[3],
        paddingHorizontal: space[4],
        borderBottomWidth: divider ? 1 : 0,
        borderBottomColor: colors.border,
        backgroundColor: pressed
          ? colors.surfaceHover
          : unread
            ? mixColor(colors.accent, colors.canvas, UNREAD_TINT)
            : "transparent",
      })}
    >
      {leading}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
          <Text numberOfLines={lines} style={[type.body, { flex: 1, minWidth: 0, color: colors.textSecondary }]}>
            <Text style={{ color: colors.textPrimary, fontWeight: unread ? "700" : "600" }}>{actor}</Text>
            {kind ? ` ${kind}` : ""}
          </Text>
          <Text style={[type.caption, { paddingLeft: space[2], paddingTop: 2, color: colors.textTertiary }]}>{date}</Text>
          {unread ? (
            <View style={{ alignSelf: "center", width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.accent }} />
          ) : null}
        </View>
        {replyPreview ? (
          <Text numberOfLines={lines} style={[type.body, { color: strongCaption ? colors.textPrimary : colors.textSecondary }]}>
            {`„${replyPreview}”`}
          </Text>
        ) : null}
        {caption ? (
          <Text numberOfLines={lines} style={[type.body, { color: strongCaption ? colors.textPrimary : colors.textSecondary }]}>
            {caption}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
