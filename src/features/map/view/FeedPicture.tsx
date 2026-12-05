import { Image } from "expo-image";
import React, { useState } from "react";
import { PixelRatio, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { mediaUrlFor } from "../../../lib/media";
import { cachedMediaSource, stableMediaCacheKey } from "../../../lib/mediaUrl";
import { imageCopyFor, type SizedImage } from "../../../lib/imageSizes";
import { Icon } from "../../../ui/controls/Icon";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { radius } from "../../../ui/tokens/webTokens";
import { mediaColors } from "../../../ui/tokens/fixedColors";

const COUNT_INSET = 8;

// The quiet "1/3" on the first picture of a post that has more.
export function PictureCount({ count, inset = COUNT_INSET }: { count: number; inset?: number }) {
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      style={{ position: "absolute", right: inset, bottom: inset, paddingHorizontal: 7, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: mediaColors.countBadge }}
    >
      <Text allowFontScaling={false} style={{ color: mediaColors.onMedia, fontSize: 11, fontWeight: "600", lineHeight: 16 }}>{`1/${count}`}</Text>
    </View>
  );
}

// A post picture in a box whose size is known before it loads, so nothing
// moves when it arrives. It draws the smallest copy that covers the box; a
// picture that fails keeps its box with a muted glyph. With `corner` the
// picture rounds itself instead of being clipped by a rounded parent: an
// overflow clip with a radius is a path clip Android redraws every frame of
// a scroll, a rounded image is not.
export function FeedPicture({
  image,
  width,
  height,
  label,
  corner,
  preview = false,
  style,
}: {
  image: SizedImage;
  width: number;
  height: number;
  label: string;
  corner?: number;
  // The open post's photo: the small copy a card already showed stands in
  // until this copy arrives, so the photo is there in the first frame.
  preview?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useUiTheme();
  const uri = mediaUrlFor(imageCopyFor(image, PixelRatio.getPixelSizeForLayoutSize(Math.max(width, height))));
  const [failed, setFailed] = useState<string | null>(null);
  const broken = !uri || failed === uri;
  const small = preview ? mediaUrlFor(image.thumb) : null;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[
        { width, height, borderRadius: corner, overflow: corner ? "visible" : "hidden", backgroundColor: colors.surfaceHover, alignItems: "center", justifyContent: "center" },
        style,
      ]}
    >
      {broken ? (
        <Icon name="image-off-outline" size={28} color={colors.textTertiary} />
      ) : (
        <Image
          accessibilityIgnoresInvertColors
          cachePolicy="memory-disk"
          contentFit="cover"
          recyclingKey={stableMediaCacheKey(uri)}
          source={cachedMediaSource(uri)}
          placeholder={small && small !== uri ? cachedMediaSource(small) : undefined}
          placeholderContentFit="cover"
          transition={0}
          onError={() => setFailed(uri)}
          style={{ width, height, borderRadius: corner }}
        />
      )}
    </View>
  );
}
