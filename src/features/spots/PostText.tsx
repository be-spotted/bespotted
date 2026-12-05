import React from "react";
import { Linking, Text, type GestureResponderEvent, type StyleProp, type TextStyle } from "react-native";

import type { ContentMention } from "../../app/types";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { linkLabel, splitCaptionLinks } from "./captionLinks";
import { splitCaptionTopics } from "./topics";

// A link in a post is one short line (docs/UI_GUIDELINES.md, "Post row"). An
// inline run of text cannot take its own ellipsis here, so it is cut by length.
const LINK_LABEL_MAX = 36;

const shortLink = (url: string) => {
  const label = linkLabel(url);
  return label.length > LINK_LABEL_MAX ? `${label.slice(0, LINK_LABEL_MAX - 1)}…` : label;
};

const openLink = (url: string) => void Linking.openURL(url).catch(() => undefined);

// webapp/src/features/spots/LinkedText.tsx: web addresses, @mentions the
// server stored and #tags in the accent colour, each opening its own page; a
// press anywhere else in the text is the text's own onPress.
export function PostText({
  text,
  mentions,
  numberOfLines,
  style,
  onPress,
  onPressIn,
  onPressOut,
  onOpenProfile,
  onOpenTopic,
}: {
  text: string;
  mentions?: readonly ContentMention[];
  numberOfLines?: number;
  style?: StyleProp<TextStyle>;
  onPress?: (event: GestureResponderEvent) => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  onOpenProfile?: (userId: string) => void;
  onOpenTopic?: (topic: string) => void;
}) {
  const { colors } = useUiTheme();
  const accent = { color: colors.accent };
  return (
    <Text numberOfLines={numberOfLines} style={style} onPress={onPress} onPressIn={onPressIn} onPressOut={onPressOut} suppressHighlighting>
      {splitCaptionLinks(text, onOpenProfile ? mentions : undefined).map((segment, index) => {
        if (segment.url) {
          const url = segment.url;
          return (
            <Text key={index} accessibilityRole="link" accessibilityHint={url} style={accent} onPress={() => openLink(url)}>
              {shortLink(segment.text)}
            </Text>
          );
        }
        const userId = segment.mentionUserId;
        if (userId && onOpenProfile) {
          return (
            <Text key={index} accessibilityRole="link" style={accent} onPress={() => onOpenProfile(userId)}>
              {segment.text}
            </Text>
          );
        }
        if (!onOpenTopic) return segment.text;
        return splitCaptionTopics(segment.text).map((part, partIndex) => {
          const topic = part.topic;
          return topic ? (
            <Text key={`${index}-${partIndex}`} accessibilityRole="link" style={accent} onPress={() => onOpenTopic(topic)}>
              {part.text}
            </Text>
          ) : (
            part.text
          );
        });
      })}
    </Text>
  );
}
