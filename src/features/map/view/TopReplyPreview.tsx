import React from "react";
import { Pressable, Text, View } from "react-native";

import type { Reply } from "../../../app/types";
import { copyOrOriginal } from "../../../lib/imageSizes";
import { mediaUrlFor } from "../../../lib/media";
import { withAlpha } from "../../../ui/theme/themeName";
import { Avatar } from "../../../ui/lists/Avatar";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { radius, space, type } from "../../../ui/tokens/webTokens";

const POST_AVATAR = 40;
const REPLY_AVATAR = 28;
const LINE = 2;
// Padding plus one author line and one body line of a real bubble.
const PLACEHOLDER_BUBBLE = 50;
const PRESSED_LAYER = 0.08;

// The 2px thread line through the centre of the avatar column
// (webapp/src/ui/ThreadLine.tsx), from the post's avatar down to the reply's.
export function ThreadLineDown() {
  const { colors } = useUiTheme();
  return <View style={{ flex: 1, width: LINE, marginTop: space[1], backgroundColor: colors.borderStrong }} />;
}

function Bridge() {
  const { colors } = useUiTheme();
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", left: (POST_AVATAR - LINE) / 2, top: -space[2], height: space[3], width: LINE, backgroundColor: colors.borderStrong }}
    />
  );
}

const rowStyle = { flexDirection: "row", gap: space[3], marginTop: space[2], paddingTop: space[1] } as const;
const avatarColumn = { width: POST_AVATAR, alignItems: "center" } as const;

// webapp/src/features/spots/PostComments.tsx: the post's most thanked reply,
// hanging off the post's avatar by the thread line, its bubble starting where
// the post text starts. The whole preview is one button that opens the
// replies, so its text stays plain.
export function TopReplyPreview({ reply, label, onOpen }: { reply: Reply; label: string; onOpen: () => void }) {
  const { colors } = useUiTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${reply.authorName}, ${reply.body}`} onPress={onOpen} style={rowStyle}>
      {({ pressed }) => (
        <>
          <Bridge />
          <View style={avatarColumn}>
            <Avatar uri={mediaUrlFor(copyOrOriginal(reply.authorAvatar, reply.authorAvatarSmallUrl))} name={reply.authorName} size={REPLY_AVATAR} />
          </View>
          {/* Both layers rounded, no overflow clip: a clipped radius is redrawn as a path every scroll frame. */}
          <View style={{ flexShrink: 1, alignSelf: "flex-start", borderRadius: radius.lg, backgroundColor: colors.surfaceHover }}>
            <View style={{ borderRadius: radius.lg, paddingTop: 6, paddingBottom: space[2], paddingHorizontal: space[3], backgroundColor: pressed ? withAlpha(colors.textPrimary, PRESSED_LAYER) : "transparent" }}>
              <Text numberOfLines={1} style={[type.caption, { fontWeight: "700", color: colors.textPrimary }]}>
                {reply.authorName}
              </Text>
              <Text numberOfLines={3} style={[type.body, { color: colors.textPrimary }]}>
                {reply.body}
              </Text>
            </View>
          </View>
        </>
      )}
    </Pressable>
  );
}

// The preview's place while the reply loads: one line of reply, the most
// common size, so the reply lands without pushing the rows below.
export function TopReplyPlaceholder() {
  const { colors } = useUiTheme();
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={rowStyle}>
      <Bridge />
      <View style={avatarColumn}>
        <View style={{ width: REPLY_AVATAR, height: REPLY_AVATAR, borderRadius: REPLY_AVATAR / 2, backgroundColor: colors.surfaceHover }} />
      </View>
      <View style={{ width: "60%", height: PLACEHOLDER_BUBBLE, borderRadius: radius.lg, backgroundColor: colors.surfaceHover }} />
    </View>
  );
}
