import React from "react";
import { Pressable, Text, View, useWindowDimensions, type GestureResponderEvent } from "react-native";

import type { AppLanguage, SpotVisibility, SpotWithMetrics } from "../../../app/types";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { radius, space, type } from "../../../ui/tokens/webTokens";
import { SUPPORT_COPY } from "../../moderation/supportCopy";
import { EventTag } from "../../spots/EventTag";
import { isPastEvent } from "../../spots/eventTime";
import { PostText } from "../../spots/PostText";
import { PostMedia } from "../../spots/PostMedia";
import { postGoneLabel } from "../../spots/timeLeft";
import { captionTopics } from "../../spots/topics";
import type { RenderTopicPills } from "../view/viewTypes";
import { detailMetaParts, detailMetaText } from "./postDetailMeta";

// spotDetail.css .detail-body: 14 18 16.
const BODY = { top: 14, side: 18, bottom: space[4] } as const;

export type PostDetailFormat = {
  formatDetailTimestamp: (value: string) => string;
  formatEventTag: (spot: SpotWithMetrics) => string;
  formatSpotDistance: (spot: Pick<SpotWithMetrics, "distanceKm">) => string;
  visibilityLabelFor: (visibility?: SpotVisibility | null) => string;
};

// The open post under its header: the text with its links, the event, the
// topics the text lacks, the media, the safety line and one muted meta line.
// A tap anywhere on it may be half of a double tap that thanks.
export function PostDetailBody({
  spot,
  language,
  format,
  meetupSafetyNote,
  paused,
  renderTopicPills,
  onOpenProfile,
  onOpenTopic,
  onPostPress,
  onPhotoPress,
}: {
  spot: SpotWithMetrics;
  language: AppLanguage;
  format: PostDetailFormat;
  meetupSafetyNote: string;
  paused?: boolean;
  renderTopicPills: RenderTopicPills;
  onOpenProfile: (userId: string) => void;
  onOpenTopic: (topic: string) => void;
  onPostPress: (event: GestureResponderEvent) => void;
  onPhotoPress: (event: GestureResponderEvent, index: number) => void;
}) {
  const { colors } = useUiTheme();
  const { width } = useWindowDimensions();
  const written = captionTopics(spot.caption);
  const pills = renderTopicPills({ ...spot, topicList: spot.topicList.filter((topic) => !written.includes(topic)) }, { expanded: true });
  const meta = detailMetaText(
    detailMetaParts(spot, {
      timestamp: format.formatDetailTimestamp,
      distance: format.formatSpotDistance,
      timeLeft: (expiresAt) => postGoneLabel(expiresAt, language),
      visibility: format.visibilityLabelFor,
    }),
  );

  return (
    <Pressable accessible={false} onPress={onPostPress} style={{ paddingTop: BODY.top, paddingHorizontal: BODY.side, paddingBottom: BODY.bottom }}>
      {spot.authorShadowed ? (
        <Text
          style={[
            type.label,
            {
              alignSelf: "flex-start",
              marginBottom: space[2],
              paddingHorizontal: 10,
              paddingVertical: 2,
              borderRadius: radius.sm,
              backgroundColor: colors.surfaceHover,
              color: colors.textSecondary,
            },
          ]}
        >
          {SUPPORT_COPY[language].accountShadowed}
        </Text>
      ) : null}
      <PostText
        text={spot.caption}
        mentions={spot.mentions}
        onOpenProfile={onOpenProfile}
        onOpenTopic={onOpenTopic}
        style={[type.lead, { color: colors.textPrimary }]}
        onPress={onPostPress}
      />
      {spot.isMeetup ? (
        <View style={{ marginTop: space[3] }}>
          <EventTag spot={spot} label={format.formatEventTag(spot)} wrap />
        </View>
      ) : null}
      {pills}
      <PostMedia spot={spot} language={language} columnWidth={width - BODY.side * 2} paused={paused} onPhotoPress={onPhotoPress} />
      {spot.isMeetup && !isPastEvent(spot, Date.now()) ? (
        <Text style={[type.caption, { marginTop: space[3], color: colors.textSecondary }]}>{meetupSafetyNote}</Text>
      ) : null}
      <Text style={[type.caption, { marginTop: space[4], color: colors.textSecondary }]}>{meta}</Text>
    </Pressable>
  );
}
