import React, { useRef } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { Extrapolation, interpolate, interpolateColor, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import { FEED_CARD_COPY } from "../../../i18n/feedCardCopy";
import { PICTURE_COPY } from "../../../i18n/pictureCopy";
import { copyOrOriginal, spotPictures } from "../../../lib/imageSizes";
import { mediaUrlFor, spotMediaFor } from "../../../lib/media";
import { usePressScale, withPressScale } from "../../../ui/motion/usePressScale";
import { PhotoViewer, usePhotoViewer } from "../../../ui/overlays/PhotoViewer";
import { withAlpha } from "../../../ui/theme/themeName";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { duration, radius, space, type } from "../../../ui/tokens/webTokens";
import { AuthorAvatar } from "../../spots/AuthorAvatar";
import { cancelPreloadHold, preloadOnHold } from "../../spots/postPreload";
import { growPostFrom } from "../postDetail/growPostFrom";
import { postViewerPhoto } from "../../spots/postViewerPhoto";
import { FeedCardStatus, hasCardStatus } from "./FeedCardStatus";
import { FeedPicture, PictureCount } from "./FeedPicture";

const AVATAR = 36;
const NEIGHBOUR_SCALE = 0.96;
// The neighbours lie this much lower; a card rises as it reaches the gutter.
const NEIGHBOUR_DROP = 4;
const NEIGHBOUR_OPACITY = 0.55;
const IN_VIEW_TINT = 0.1;
const META_LINE = 16;
const PHOTO = { min: 80, share: 0.27, max: 112 } as const;

export type CardFormat = {
  anonymousLabel: string;
  anonymousName: string;
  formatEventTag: (spot: SpotWithMetrics) => string;
  formatFeedDistance: (spot: Pick<SpotWithMetrics, "distanceKm">) => string;
  formatFeedTimestamp: (value: string) => string;
  language: AppLanguage;
};

type FeedCardProps = {
  item: SpotWithMetrics;
  format: CardFormat;
  width: number;
  height: number;
  // Where the row stops with this card in view, and the row's scroll position.
  offset: number;
  interval: number;
  scrollX: SharedValue<number>;
  // Neighbours shrink toward the edges; off with reduced motion.
  depth: boolean;
  inView: boolean;
  dimmed: boolean;
  onOpen: (spot: SpotWithMetrics) => void;
};

const photoWidth = (cardWidth: number) => Math.round(Math.min(PHOTO.max, Math.max(PHOTO.min, cardWidth * PHOTO.share)));

// webapp/src/features/map/FeedCarousel.tsx FeedCard: the author line, two
// lines of text (three when there is no status line), the time left or the
// meetup time, the reply count, and the photo flush with the card's right
// edge, which opens the photo viewer. The author's name wins its line: the distance and then the time wrap away to a
// clipped second line, so they drop out whole and the name takes the ellipsis
// only when it alone is longer.
export const FeedCard = React.memo(function FeedCard({ item, format, width, height, offset, interval, scrollX, depth, inView, dimmed, onOpen }: FeedCardProps) {
  const { colors } = useUiTheme();
  // The author line is one line tall at any system text size.
  const metaLine = Math.ceil(META_LINE * useWindowDimensions().fontScale);
  const { language } = format;
  const copy = FEED_CARD_COPY[language];
  const anonymous = !!item.isAnonymous;
  const name = anonymous ? format.anonymousName : item.authorName;
  const media = spotMediaFor(item);
  const pictures = media?.kind === "image" ? spotPictures(item) : [];
  const status = hasCardStatus(item, language);
  const meta = [format.formatFeedTimestamp(item.createdAt), Number.isFinite(item.distanceKm) ? format.formatFeedDistance(item) : null].filter(
    (part): part is string => !!part,
  );
  const photo = pictures[0] ? photoWidth(width) : 0;
  const viewer = usePhotoViewer();
  const openPhoto = () => {
    const shown = postViewerPhoto(item, language);
    if (shown) viewer.open(shown);
  };

  // Pressed where a press opens the post: tinted at once, faded on release.
  // The whole card gives way under the finger (usePressScale).
  const pressed = useSharedValue(0);
  const press = usePressScale();
  const cardRef = useRef<View>(null);
  const base = colors.surfaceRaised;
  const hover = colors.surfaceHover;
  const cardStyle = useAnimatedStyle(() => {
    const backgroundColor = interpolateColor(pressed.value, [0, 1], [base, hover]);
    const share = depth ? Math.min(1, Math.abs(scrollX.value - offset) / interval) : 0;
    return {
      backgroundColor,
      transform: [
        { translateY: interpolate(share, [0, 1], [0, NEIGHBOUR_DROP], Extrapolation.CLAMP) },
        { scale: interpolate(share, [0, 1], [1, NEIGHBOUR_SCALE], Extrapolation.CLAMP) * press.scale.value },
      ],
    };
  }, [base, depth, hover, interval, offset]);
  const openHandlers = withPressScale(
    {
      onPressIn: () => {
        pressed.value = 1;
        preloadOnHold(item);
      },
      onPressOut: () => {
        pressed.value = withTiming(0, { duration: duration.fast });
        cancelPreloadHold();
      },
    },
    press.handlers,
    () => {
      // The post grows out of the whole card.
      growPostFrom(cardRef, radius.lg);
      onOpen(item);
    },
  );
  const photoHandlers = withPressScale({}, press.handlers, openPhoto);

  return (
    <Animated.View
      ref={cardRef}
      style={[
        {
          width,
          height,
          flexDirection: "row",
          overflow: "hidden",
          borderRadius: radius.lg,
          borderWidth: 1,
          borderColor: inView ? colors.accent : colors.border,
          opacity: dimmed ? NEIGHBOUR_OPACITY : 1,
        },
        cardStyle,
      ]}
    >
      {inView ? <InViewTint color={withAlpha(colors.accent, IN_VIEW_TINT)} pressed={pressed} /> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${anonymous ? format.anonymousLabel : item.authorName}: ${item.caption}`}
        {...openHandlers}
        style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 10, paddingLeft: space[3], paddingRight: photo ? 10 : space[3] }}
      >
        <AuthorAvatar
          author={anonymous ? { anonymous: true, label: format.anonymousLabel } : { name: item.authorName, avatarUri: mediaUrlFor(copyOrOriginal(item.authorAvatar, item.authorAvatarSmallUrl)) }}
          size={AVATAR}
        />
        <View style={{ flex: 1, minWidth: 0, alignSelf: "stretch", gap: 2 }}>
          <View style={{ height: metaLine, flexDirection: "row", flexWrap: "wrap", overflow: "hidden" }}>
            <Text numberOfLines={1} style={[type.label, { fontSize: 14, flexShrink: 1, maxWidth: "100%", color: colors.textPrimary }]}>
              {name}
            </Text>
            {meta.map((part, index) => (
              <Text key={index} style={[type.caption, { flexShrink: 0, color: colors.textSecondary }]}>{` · ${part}`}</Text>
            ))}
          </View>
          <Text numberOfLines={status ? 2 : 3} style={[type.body, { color: colors.textPrimary }]}>
            {item.caption}
          </Text>
          {status ? <FeedCardStatus item={item} language={language} tag={format.formatEventTag(item)} line={metaLine} /> : null}
        </View>
      </Pressable>
      {pictures[0] ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={pictures.length > 1 ? `${copy.openPhoto}, ${PICTURE_COPY[language].count(pictures.length)}` : copy.openPhoto}
          {...photoHandlers}
        >
          <FeedPicture image={pictures[0]} width={photo} height={height - 2} label={copy.photo} />
          {pictures.length > 1 ? <PictureCount count={pictures.length} inset={6} /> : null}
        </Pressable>
      ) : null}
      {inView ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius.lg - 1, borderWidth: 1, borderColor: colors.accent }]} />
      ) : null}
      <PhotoViewer photo={viewer.photo} onClose={viewer.close} />
    </Animated.View>
  );
});

// The in-view card's accent tint; a press shows the pressed surface instead.
function InViewTint({ color, pressed }: { color: string; pressed: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({ opacity: 1 - pressed.value }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: color }, style]} />;
}

// The row's own box while its first cards load, card shaped, so nothing
// moves when the cards arrive (webapp/src/features/map/CardRowPlaceholder.tsx).
export function CardRowPlaceholder({ label, cardWidth, height }: { label: string; cardWidth: number; height: number }) {
  const { colors } = useUiTheme();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, overflow: "hidden" }}>
      {[0, 1].map((index) => (
        <View
          key={index}
          style={{
            width: cardWidth,
            height,
            flexDirection: "row",
            gap: 10,
            paddingVertical: 10,
            paddingHorizontal: space[3],
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surfaceRaised,
          }}
        >
          <View style={{ width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, backgroundColor: colors.surfaceHover }} />
          <View style={{ flex: 1, gap: space[2], paddingTop: space[1] }}>
            {["44%", "92%", "62%"].map((lineWidth) => (
              <View key={lineWidth} style={{ width: lineWidth as `${number}%`, height: 12, borderRadius: radius.sm, backgroundColor: colors.surfaceHover }} />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}
