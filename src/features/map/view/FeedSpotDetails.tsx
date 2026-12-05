import React from "react";
import { Text, View } from "react-native";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import { topicFromHubId } from "../../../lib/text";
import { Icon, type IconName } from "../../../ui/controls/Icon";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { space, type } from "../../../ui/tokens/webTokens";
import { EventTag } from "../../spots/EventTag";
import { pillTopics } from "../../spots/pillTopics";
import { isSpotActive } from "../../spots/storage";
import { postGoneLabel } from "../../spots/timeLeft";
import type { AppCopy } from "./viewTypes";

type TagsContext = {
  activeHubId: string;
  closeTopicHub: () => void;
  featuredTopicRank: ReadonlyMap<string, number>;
  openTopicHub: (topic: string) => void;
};

// webapp/src/features/spots/SpotTopicPills.tsx in a feed row: plain accent
// tags, only for topics the text does not already link as #tags.
export function FeedSpotTags({ ctx, spot }: { ctx: TagsContext; spot: SpotWithMetrics }) {
  const { colors } = useUiTheme();
  const activeTopic = topicFromHubId(ctx.activeHubId);
  const topics = pillTopics(spot, activeTopic, ctx.featuredTopicRank);
  if (!topics.length) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space[3], rowGap: space[1], marginTop: space[2] }}>
      {topics.map((topic) => {
        const active = topic === activeTopic;
        return (
          <Text
            key={topic}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            numberOfLines={1}
            onPress={() => (active ? ctx.closeTopicHub() : ctx.openTopicHub(topic))}
            suppressHighlighting
            style={[type.caption, { fontSize: 14, maxWidth: 180, paddingVertical: 4, color: colors.accent }]}
          >
            {`#${topic}`}
          </Text>
        );
      })}
    </View>
  );
}

type StatusContext = {
  formatEventTag: (spot: SpotWithMetrics) => string;
  formatExpiresAt: (value?: string | null) => string;
  language: AppLanguage;
  t: AppCopy;
};

function StatusPart({ icon, label, color, accessibilityLabel }: { icon: IconName; label: string; color: string; accessibilityLabel?: string }) {
  return (
    <View accessible accessibilityLabel={accessibilityLabel ?? label} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Icon name={icon} size={14} color={color} />
      <Text style={[type.caption, { color }]}>{label}</Text>
    </View>
  );
}

// One status line under the text: the event time, the time left (only under
// three days) or "expired" for an expired post of the author, and the
// followers-only mark.
export function FeedSpotStatus({ ctx, spot, now = Date.now() }: { ctx: StatusContext; spot: SpotWithMetrics; now?: number }) {
  const { colors } = useUiTheme();
  const { t } = ctx;
  const expired = !!spot.expiresAt && !isSpotActive(spot);
  const timeLeft = spot.expiresAt ? postGoneLabel(spot.expiresAt, ctx.language, now) : null;
  const followers = spot.visibility === "followers";
  if (!spot.isMeetup && !expired && !timeLeft && !followers) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space[3], rowGap: space[1], marginTop: space[2] }}>
      {spot.isMeetup ? <EventTag spot={spot} label={ctx.formatEventTag(spot)} now={now} /> : null}
      {expired ? (
        <StatusPart icon="clock-alert-outline" label={t.expiredSpot} color={colors.danger} />
      ) : timeLeft ? (
        <StatusPart icon="timer-outline" label={timeLeft} color={colors.textTertiary} accessibilityLabel={`${timeLeft}, ${t.activeUntil} ${ctx.formatExpiresAt(spot.expiresAt)}`} />
      ) : null}
      {followers ? <StatusPart icon="account-heart-outline" label={t.composerFollowers} color={colors.textTertiary} /> : null}
    </View>
  );
}
