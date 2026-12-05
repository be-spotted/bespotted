import React, { useEffect, useState } from "react";
import { AccessibilityInfo, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";

import type { AppLanguage } from "../../app/types";
import { Icon } from "../../ui/controls/Icon";
import { usePopGrow } from "../../ui/motion/usePopGrow";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { radius, space, type } from "../../ui/tokens/webTokens";
import { TOP_BAR_AVATAR } from "../map/view/TopBar";
import { FEEDBACK_LAYER } from "./feedbackLayer";
import { SUPPORT_COPY } from "./supportCopy";
import { useStoreValue, valueStore } from "../../lib/valueStore";

// webapp/src/features/moderation/FeedbackThanks.tsx and moderation.css
// .feedback-thanks: shown for SHOWN_MS, GAP from the avatar's left side.
const SHOWN_MS = 2600;
const GAP = 8;
const HEIGHT = 40;
const ICON = 20;

const sentAt = valueStore(0);

// Called when a feedback message was stored.
export function showFeedbackThanks() {
  sentAt.set(Date.now());
}

// The thanks for a sent message: it comes out of the avatar the note hung on,
// on the menu spring, and leaves by itself. Not a toast, so the answer is
// where the person was looking.
export function FeedbackThanks({ language, topInset }: { language: AppLanguage; topInset: number }) {
  const at = useStoreValue(sentAt);
  const [shown, setShown] = useState(false);
  const text = SUPPORT_COPY[language].feedbackSent;
  useEffect(() => {
    // A screen started again later must not thank for an old message.
    if (!at || Date.now() - at >= SHOWN_MS) return;
    setShown(true);
    AccessibilityInfo.announceForAccessibility(text);
    const timer = setTimeout(() => setShown(false), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [at, text]);
  if (!shown) return null;
  return <ThanksPill text={text} topInset={topInset} />;
}

function ThanksPill({ text, topInset }: { text: string; topInset: number }) {
  const { colors } = useUiTheme();
  const { width } = useWindowDimensions();
  const grow = usePopGrow(true);
  const avatarLeft = width - TOP_BAR_AVATAR.right - TOP_BAR_AVATAR.size;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={FEEDBACK_LAYER}>
      <Animated.View
        style={[
          styles.pill,
          {
            top: topInset + TOP_BAR_AVATAR.top + TOP_BAR_AVATAR.size / 2 - HEIGHT / 2,
            right: width - avatarLeft + GAP,
            borderColor: colors.borderStrong,
            backgroundColor: colors.surfaceRaised,
          },
          grow,
        ]}
      >
        <Icon name="check" size={ICON} color={colors.park} />
        <Text numberOfLines={1} style={[type.label, { color: colors.textPrimary }]}>
          {text}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    position: "absolute",
    height: HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingLeft: space[3],
    paddingRight: space[4],
    borderWidth: 1,
    borderRadius: radius.pill,
    transformOrigin: "right center",
  },
});
