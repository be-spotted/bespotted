import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { mediaUrlFor } from "../../lib/media";
import { Avatar } from "../../ui/lists/Avatar";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { elevation, nativeTargetMin, radius, space, type } from "../../ui/tokens/webTokens";
import type { MentionSuggestion } from "./useMentionSearch";

const MAX_HEIGHT = 264;

// webapp/src/features/spots/MentionSuggestions.tsx and composer.css: people
// to mention in a raised list over (or under) the field, a 28px picture, the
// name and the @handle. A tap writes the handle; the field keeps the keyboard.
export function MentionSuggestions({
  suggestions,
  label,
  placement,
  onPick,
}: {
  suggestions: readonly MentionSuggestion[];
  label: string;
  placement: "above" | "below";
  onPick: (suggestion: MentionSuggestion) => void;
}) {
  const { colors } = useUiTheme();
  if (!suggestions.length) return null;
  return (
    <View
      accessibilityRole="list"
      accessibilityLabel={label}
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        zIndex: 5,
        ...(placement === "above" ? { bottom: "100%", marginBottom: space[1] } : { top: "100%", marginTop: space[1] }),
        maxHeight: MAX_HEIGHT,
        paddingVertical: space[1],
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: radius.md,
        backgroundColor: colors.surfaceRaised,
        boxShadow: elevation.menu,
      }}
    >
      <ScrollView keyboardShouldPersistTaps="always" nestedScrollEnabled>
        {suggestions.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={`${item.displayName}, @${item.handle}`}
            onPress={() => onPick(item)}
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
              <Text numberOfLines={1} style={[type.body, { fontWeight: "600", color: colors.textPrimary }]}>
                {item.displayName}
              </Text>
              <Text numberOfLines={1} style={[type.caption, { color: colors.textSecondary }]}>
                @{item.handle}
              </Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
