import React from "react";
import { Pressable, Text, View } from "react-native";

import { Avatar } from "../../ui/lists/Avatar";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { radius, space, type } from "../../ui/tokens/webTokens";

const PICTURE = 40;
const MIN_HEIGHT = 48;

// webapp/src/ui/HeaderPerson.tsx: the other side of a chat as the panel's
// title, a 40px picture, the name and the @handle under it. A tap opens their
// profile.
export function ChatHeaderPerson({
  name,
  handle,
  avatarUri,
  openLabel,
  onOpen,
}: {
  name: string;
  handle: string | null;
  avatarUri: string | null;
  openLabel: string;
  onOpen: () => void;
}) {
  const { colors } = useUiTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${openLabel}: ${name}`}
      onPress={onOpen}
      style={({ pressed }) => ({
        flex: 1,
        minWidth: 0,
        minHeight: MIN_HEIGHT,
        paddingHorizontal: space[2],
        borderRadius: radius.md,
        flexDirection: "row",
        alignItems: "center",
        gap: space[3],
        backgroundColor: pressed ? colors.surfaceHover : "transparent",
      })}
    >
      <Avatar uri={avatarUri} name={name} size={PICTURE} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={[type.body, { fontWeight: "700", color: colors.textPrimary }]}>
          {name}
        </Text>
        {handle ? (
          <Text numberOfLines={1} style={[type.body, { color: colors.textSecondary }]}>
            {handle}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
