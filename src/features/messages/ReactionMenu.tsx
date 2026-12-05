import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { useSafeAreaFrame } from "react-native-safe-area-context";

import type { ReactionEmoji } from "../../lib/api/messagesApi";
import { Icon, type IconName } from "../../ui/controls/Icon";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { elevation, nativeTargetMin, radius, space, type } from "../../ui/tokens/webTokens";
import { chatPalette } from "./chatColors";
import { REACTION_EMOJI, REACTION_GLYPHS, type ReactionsCopy } from "./messageReactions";
import { reactionMenuPlacement, type Box, type Size } from "./reactionMenuPlacement";
import { AnchoredModal } from "../../ui/overlays/FullWindowModal";

export type MenuAction = { label: string; icon: IconName; danger?: boolean; run: () => void };

const EMOJI_SIZE = 24;
const ACTION_ICON = 20;

// webapp/src/features/messages/ReactionMenu.tsx: one row of emoji over the
// bubble, with the message's own action under it when it opened from a long
// press. Back or a tap outside closes it.
export function ReactionMenu({
  anchor,
  alignEnd,
  copy,
  current,
  action,
  onPick,
  onClose,
}: {
  anchor: React.RefObject<View | null>;
  alignEnd: boolean;
  copy: ReactionsCopy;
  current: string | null;
  action: MenuAction | null;
  onPick: (emoji: ReactionEmoji) => void;
  onClose: () => void;
}) {
  const { colors } = useUiTheme();
  const palette = chatPalette(colors);
  const screen = useSafeAreaFrame();
  const [bubble, setBubble] = useState<Box | null>(null);
  const [size, setSize] = useState<Size | null>(null);

  useEffect(() => {
    anchor.current?.measureInWindow((x, y, width, height) => setBubble({ x, y, width, height }));
  }, [anchor]);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((known) => (known && known.width === width && known.height === height ? known : { width, height }));
  };
  const position = bubble && size ? reactionMenuPlacement(bubble, size, screen, alignEnd) : null;

  return (
    <AnchoredModal onRequestClose={onClose}>
      <Pressable
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={StyleSheet.absoluteFill}
        onPress={onClose}
      />
      <View
        accessibilityRole="menu"
        accessibilityLabel={copy.picker}
        accessibilityViewIsModal
        onLayout={onLayout}
        style={{
          position: "absolute",
          top: position?.top ?? 0,
          left: position?.left ?? 0,
          opacity: position ? 1 : 0,
          padding: space[1],
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: radius.lg,
          backgroundColor: colors.surfaceRaised,
          boxShadow: elevation.menu,
        }}
      >
        <View style={{ flexDirection: "row", gap: 2 }}>
          {REACTION_EMOJI.map((emoji) => {
            const picked = current === emoji;
            return (
              <Pressable
                key={emoji}
                accessibilityRole="menuitem"
                accessibilityLabel={copy.names[emoji]}
                accessibilityState={{ checked: picked }}
                onPress={() => {
                  onPick(emoji);
                  onClose();
                }}
                style={({ pressed }) => ({
                  width: nativeTargetMin,
                  height: nativeTargetMin,
                  borderRadius: nativeTargetMin / 2,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: picked ? palette.pickedEmoji : pressed ? colors.surfaceHover : "transparent",
                })}
              >
                <Text allowFontScaling={false} style={{ fontSize: EMOJI_SIZE, lineHeight: EMOJI_SIZE + 6 }}>
                  {REACTION_GLYPHS[emoji]}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {action ? (
          <Pressable
            accessibilityRole="menuitem"
            onPress={() => {
              onClose();
              action.run();
            }}
            style={({ pressed }) => ({
              minHeight: nativeTargetMin,
              marginTop: space[1],
              paddingHorizontal: space[3],
              flexDirection: "row",
              alignItems: "center",
              gap: space[3],
              borderTopWidth: 1,
              borderTopColor: colors.border,
              backgroundColor: pressed ? colors.surfaceHover : "transparent",
            })}
          >
            <Icon name={action.icon} size={ACTION_ICON} color={action.danger ? colors.danger : colors.textSecondary} />
            <Text style={[type.body, { color: action.danger ? colors.danger : colors.textPrimary }]}>{action.label}</Text>
          </Pressable>
        ) : null}
      </View>
    </AnchoredModal>
  );
}
