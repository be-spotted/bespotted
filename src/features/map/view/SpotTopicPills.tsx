import React from "react";
import { Pressable, Text, View } from "react-native";

import { useUiTheme } from "../../../ui/theme/UiTheme";
import { nativeTargetMin, space, type } from "../../../ui/tokens/webTokens";

type SpotTopicPillsProps = {
  activeTopic: string | null;
  onPress: (topic: string) => void;
  topics: string[];
};

const LINE = 24;
const SLOP = (nativeTargetMin - LINE) / 2;

// webapp/src/features/spots/SpotTopicPills.tsx with posts.css .topic-pill:
// plain accent #tags that wrap, no chip and no icon; the active one is bold.
export function SpotTopicPills({ activeTopic, onPress, topics }: SpotTopicPillsProps) {
  const { colors } = useUiTheme();
  if (!topics.length) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space[3], rowGap: space[1], marginTop: space[2] }}>
      {topics.map((topic) => {
        const active = topic === activeTopic;
        return (
          <Pressable
            key={topic}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onPress(topic)}
            hitSlop={{ top: SLOP, bottom: SLOP }}
          >
            <Text
              numberOfLines={1}
              style={[
                type.caption,
                { fontSize: 14, lineHeight: LINE, maxWidth: 180, color: colors.accent, fontWeight: active ? "700" : "400" },
              ]}
            >
              {`#${topic}`}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
