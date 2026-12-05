import React, { useCallback, useState } from "react";
import { Text, View } from "react-native";

import type { AppLanguage } from "../../../app/types";
import { thanksCountLabel } from "../../../i18n/thanksCountCopy";
import { Icon } from "../../../ui/controls/Icon";
import { useMotion } from "../../../ui/motion/motion";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { layout, type } from "../../../ui/tokens/webTokens";
import { ACTION_CIRCLE, ACTION_LINE, ICON_SIZE, PostActionButton, type PostActionSize } from "./PostActionButton";
import { ThanksAnswer } from "./ThanksAnswer";

const MAX_SHOWN_COUNT = 999;
// Room for "999+" next to the heart, so a new thanks never moves the icons after it.
const COUNT_ROOM: Record<PostActionSize, number> = { regular: 36, compact: 32 };

// webapp/src/features/spots/actions/LikeButton.tsx. Only the author sees a
// count: their own post or reply has no heart button, its place shows a quiet
// outline heart (not a control) with the number once someone thanked.
// Everyone else's heart is the plain button in a slot of the same width; a
// guest's tap reaches onToggle, whose toggle asks them to sign in. A thanks
// that turns on while the heart is on screen is answered (ThanksAnswer),
// however it was given: the button or a double tap on the post.
export function LikeButton({
  liked,
  own,
  label,
  size = "regular",
  count = 0,
  language,
  onToggle,
}: {
  liked: boolean;
  own: boolean;
  label: string;
  size?: PostActionSize;
  count?: number;
  language: AppLanguage;
  onToggle: () => void;
}) {
  const { colors } = useUiTheme();
  const { reduced } = useMotion();
  const [seenLiked, setSeenLiked] = useState(liked);
  const [answer, setAnswer] = useState(0);
  if (seenLiked !== liked) {
    setSeenLiked(liked);
    setAnswer(liked && !own && !reduced ? Date.now() : 0);
  }
  const endAnswer = useCallback(() => setAnswer(0), []);
  const line = ACTION_LINE[size];
  const slot = (size === "regular" ? layout.targetMin : line) + COUNT_ROOM[size];
  if (!own) {
    // Everyone else's heart takes the author's slot width, so reply sits at
    // one offset from the heart in every row and in the open post.
    return (
      <View style={{ width: slot, flexDirection: "row", alignItems: "center", paddingLeft: size === "compact" ? 2 : 0 }}>
        <PostActionButton
          icon={liked ? "heart" : "heart-outline"}
          label={label}
          tone="like"
          active={liked}
          size={size}
          onPress={onToggle}
          iconAnswer={answer ? <ThanksAnswer key={answer} size={ICON_SIZE[size]} onDone={endAnswer} /> : undefined}
        />
      </View>
    );
  }
  const circle = ACTION_CIRCLE[size];
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={thanksCountLabel(count, language)}
      style={{ width: slot, height: line, flexDirection: "row", alignItems: "center" }}
    >
      <View style={{ width: circle, height: circle, alignItems: "center", justifyContent: "center", marginHorizontal: size === "regular" ? 2 : 0 }}>
        <Icon name="heart-outline" size={ICON_SIZE[size]} color={colors.textTertiary} />
      </View>
      {count > 0 ? (
        <Text style={[size === "regular" ? type.body : type.caption, { color: colors.textTertiary, marginLeft: -2, fontVariant: ["tabular-nums"] }]}>
          {count > MAX_SHOWN_COUNT ? `${MAX_SHOWN_COUNT}+` : count}
        </Text>
      ) : null}
    </View>
  );
}
