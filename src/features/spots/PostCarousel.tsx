import { Image } from "expo-image";
import React, { useState } from "react";
import { PixelRatio, Pressable, ScrollView, Text, View, type GestureResponderEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";

import type { AppLanguage } from "../../app/types";
import { PICTURE_COPY } from "../../i18n/pictureCopy";
import { imageCopyFor, type SizedImage } from "../../lib/imageSizes";
import { mediaUrlFor } from "../../lib/media";
import { cachedMediaSource, stableMediaCacheKey } from "../../lib/mediaUrl";
import { radius, space } from "../../ui/tokens/webTokens";
import { isLoadedPage } from "../../ui/overlays/photoViewerMath";
import type { MediaBox } from "./postMediaBox";
import { mediaColors } from "../../ui/tokens/fixedColors";

// spotDetail.css .post-carousel: black box, white dots on a dark pill over the
// bottom edge. The photo is always shown on black, in every theme.
const LOOK = { background: mediaColors.backdrop, dots: mediaColors.carouselDots, dot: mediaColors.carouselDot, current: mediaColors.onMedia } as const;
const DOT = 6;

// webapp/src/features/spots/PostCarousel.tsx: a post's pictures in a row that
// pages sideways in one reserved box. A slide loads its sized copy when it
// comes near; a tap reports which picture it landed on.
export function PostCarousel({
  pictures,
  language,
  box,
  onPress,
}: {
  pictures: readonly SizedImage[];
  language: AppLanguage;
  box: MediaBox;
  onPress: (event: GestureResponderEvent, index: number) => void;
}) {
  const copy = PICTURE_COPY[language];
  const [index, setIndex] = useState(0);
  const count = pictures.length;
  const pixels = PixelRatio.getPixelSizeForLayoutSize(Math.max(box.width, box.height));
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const at = Math.round(event.nativeEvent.contentOffset.x / box.width);
    const next = Math.min(count - 1, Math.max(0, at));
    if (next !== index) setIndex(next);
  };

  return (
    <View
      accessibilityLabel={copy.pictures}
      style={{ width: box.width, height: box.height, marginTop: space[4], borderRadius: radius.lg, overflow: "hidden", backgroundColor: LOOK.background }}
    >
      <ScrollView
        horizontal
        pagingEnabled
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={onScroll}
        overScrollMode="never"
      >
        {pictures.map((picture, at) => {
          const label = copy.position(at + 1, count);
          const uri = mediaUrlFor(imageCopyFor(picture, pixels));
          // The first slide shows the small copy the card showed until its own arrives.
          const preview = at === 0 ? mediaUrlFor(picture.thumb) : null;
          return (
            <Pressable
              key={`${at}:${picture.original}`}
              accessibilityRole="imagebutton"
              accessibilityLabel={label}
              onPress={(event) => onPress(event, at)}
              style={{ width: box.width, height: box.height }}
            >
              {uri && isLoadedPage(at, index) ? (
                <Image
                  accessibilityIgnoresInvertColors
                  cachePolicy="memory-disk"
                  contentFit="contain"
                  recyclingKey={stableMediaCacheKey(uri)}
                  source={cachedMediaSource(uri)}
                  placeholder={preview && preview !== uri ? cachedMediaSource(preview) : undefined}
                  placeholderContentFit="contain"
                  style={{ width: box.width, height: box.height }}
                />
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          position: "absolute",
          bottom: 10,
          alignSelf: "center",
          flexDirection: "row",
          gap: DOT,
          paddingVertical: 5,
          paddingHorizontal: space[2],
          borderRadius: radius.pill,
          backgroundColor: LOOK.dots,
        }}
      >
        {pictures.map((picture, at) => (
          <View
            key={`${at}:${picture.original}`}
            style={{ width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: at === index ? LOOK.current : LOOK.dot }}
          />
        ))}
      </View>
      <Text accessibilityLiveRegion="polite" style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}>
        {copy.position(index + 1, count)}
      </Text>
    </View>
  );
}
