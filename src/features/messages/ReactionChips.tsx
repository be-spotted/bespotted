import React from "react";
import { Pressable, Text, View } from "react-native";

import type { ReactionEmoji } from "../../lib/api/messagesApi";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { nativeTargetMin, radius, type } from "../../ui/tokens/webTokens";
import { chatPalette } from "./chatColors";
import { REACTION_GLYPHS, type ReactionChip } from "./messageReactions";

const CHIP = { height: 22, minWidth: 28, paddingHorizontal: 6 } as const;
const EMOJI = { fontSize: 13, lineHeight: 20 } as const;
// The pills sit on the bubble's bottom edge, moved up into the bubble, so a
// new one never changes the height of the list.
const LIFT = -10;
const CHIP_HIT = (nativeTargetMin - CHIP.height) / 2;

// The reactions under a bubble: one pill per emoji with its count above one.
// Only your own pill is a button, and a tap takes it off.
export function ReactionChips({ chips, onToggle }: { chips: ReactionChip[]; onToggle: (emoji: ReactionEmoji) => void }) {
  const { colors } = useUiTheme();
  const palette = chatPalette(colors);
  if (!chips.length) return null;
  return (
    <View style={{ flexDirection: "row", gap: 2, transform: [{ translateY: LIFT }] }}>
      {chips.map((chip) => {
        const body = (
          <>
            <Text allowFontScaling={false} style={EMOJI}>
              {REACTION_GLYPHS[chip.emoji]}
            </Text>
            {chip.count > 1 ? (
              <Text style={[type.caption, { fontWeight: "600", color: colors.textSecondary }]}>{chip.count}</Text>
            ) : null}
          </>
        );
        const look = {
          height: CHIP.height,
          minWidth: CHIP.minWidth,
          paddingHorizontal: CHIP.paddingHorizontal,
          flexDirection: "row" as const,
          alignItems: "center" as const,
          justifyContent: "center" as const,
          gap: 2,
          borderWidth: 1,
          borderRadius: radius.pill,
          borderColor: chip.mine ? palette.myReactionLine : palette.reactionLine,
          backgroundColor: chip.mine ? palette.myReaction : palette.reaction,
        };
        return chip.mine ? (
          <Pressable
            key={chip.emoji}
            accessibilityRole="button"
            accessibilityLabel={chip.label}
            hitSlop={{ top: CHIP_HIT, bottom: CHIP_HIT, left: 4, right: 4 }}
            onPress={() => onToggle(chip.emoji)}
            style={look}
          >
            {body}
          </Pressable>
        ) : (
          <View key={chip.emoji} accessible accessibilityRole="image" accessibilityLabel={chip.label} style={look}>
            {body}
          </View>
        );
      })}
    </View>
  );
}
