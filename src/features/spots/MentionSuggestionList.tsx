import React from "react";
import { Pressable, Text, View } from "react-native";

import { Avatar } from "../../ui/lists/Avatar";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { elevation, nativeTargetMin, radius, space, type } from "../../ui/tokens/webTokens";
import { mediaUrlFor } from "../../lib/media";
import type { MentionInput } from "./useMentionInput";

// webapp MentionSuggestions (.mention-suggestions): a list floating over the
// form under the field, so opening it never moves anything.
const LIST_MAX_HEIGHT = 264;
const NAME = { fontSize: 15, lineHeight: 20, fontWeight: "600" } as const;

export function MentionSuggestionList({ input, label }: { input: MentionInput; label: string }) {
  const { colors } = useUiTheme();
  if (!input.open) return null;
  return (
    <View
      accessibilityLabel={label}
      style={{
        position: "absolute",
        top: "100%",
        left: 0,
        right: 0,
        marginTop: space[1],
        maxHeight: LIST_MAX_HEIGHT,
        paddingVertical: space[1],
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: radius.md,
        backgroundColor: colors.surfaceRaised,
        boxShadow: elevation.menu,
        overflow: "hidden",
      }}
    >
      {input.suggestions.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={`${item.displayName}, @${item.handle}`}
          onPress={() => input.pick(item)}
          style={({ pressed }) => ({
            minHeight: nativeTargetMin,
            paddingVertical: space[2],
            paddingHorizontal: space[3],
            flexDirection: "row",
            alignItems: "center",
            gap: space[3],
            backgroundColor: pressed ? colors.surfaceHover : "transparent",
          })}
        >
          <Avatar uri={mediaUrlFor(item.avatarUrl)} name={item.displayName} size={28} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={[NAME, { color: colors.textPrimary }]}>
              {item.displayName}
            </Text>
            <Text numberOfLines={1} style={[type.caption, { color: colors.textSecondary }]}>
              @{item.handle}
            </Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}
