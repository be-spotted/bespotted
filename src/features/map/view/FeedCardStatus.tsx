import React from "react";
import { Text, View } from "react-native";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import { Icon } from "../../../ui/controls/Icon";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { space, type } from "../../../ui/tokens/webTokens";
import { eventTagParts } from "../../spots/eventTagParts";
import { isPastEvent } from "../../spots/eventTime";
import { timeLeftLabel } from "../../spots/timeLeft";

const ICON = 14;
// About one space wide: the parts are drawn without their spaces, so a part
// that wraps away takes its space with it.
const PART_GAP = 4;

// The card's status line exists only with an event, a time left or replies.
export const hasCardStatus = (item: SpotWithMetrics, language: AppLanguage) =>
  item.isMeetup || (item.repliesCount ?? 0) > 0 || (!!item.expiresAt && !!timeLeftLabel(item.expiresAt, language));

// webapp/src/features/map/FeedCardStatus.tsx CardEventTag: the parts wrap away
// to a clipped second line, so the label and then the weekday drop out whole;
// the date and time take an ellipsis only when they alone are too long.
function CardEventTag({ item, tag, line }: { item: SpotWithMetrics; tag: string; line: number }) {
  const { colors } = useUiTheme();
  const color = isPastEvent(item, Date.now()) ? colors.textTertiary : colors.meetupStrong;
  return (
    <View accessible accessibilityLabel={tag} style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1, minWidth: 0 }}>
      <Icon name="calendar-account-outline" size={ICON} color={color} />
      <View style={{ height: line, flexShrink: 1, minWidth: 0, flexDirection: "row-reverse", flexWrap: "wrap", justifyContent: "flex-end", columnGap: PART_GAP, overflow: "hidden" }}>
        {eventTagParts(tag).map((part, index) => (
          <Text key={index} numberOfLines={1} style={[type.label, { color, flexShrink: index === 0 ? 1 : 0 }]}>
            {part.trim()}
          </Text>
        ))}
      </View>
    </View>
  );
}

// The card's status line: the event time or the time left, then the replies.
// The time gives way and the reply count never does.
export function FeedCardStatus({ item, language, tag, line }: { item: SpotWithMetrics; language: AppLanguage; tag: string; line: number }) {
  const { colors } = useUiTheme();
  const replies = item.repliesCount ?? 0;
  const timeLeft = !item.isMeetup && item.expiresAt ? timeLeftLabel(item.expiresAt, language) : null;
  return (
    <View style={{ marginTop: "auto", flexDirection: "row", alignItems: "center", gap: space[3], overflow: "hidden" }}>
      {item.isMeetup ? (
        <CardEventTag item={item} tag={tag} line={line} />
      ) : timeLeft ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1, minWidth: 0 }}>
          <Icon name="timer-outline" size={ICON} color={colors.textSecondary} />
          <Text numberOfLines={1} style={[type.caption, { flexShrink: 1, color: colors.textSecondary }]}>
            {timeLeft}
          </Text>
        </View>
      ) : null}
      {replies > 0 ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
          <Icon name="comment-outline" size={ICON} color={colors.textSecondary} />
          <Text style={[type.caption, { color: colors.textSecondary }]}>{replies}</Text>
        </View>
      ) : null}
    </View>
  );
}
