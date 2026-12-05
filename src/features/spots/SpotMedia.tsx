import { useVideoPlayer, VideoView } from "expo-video";
import { Image } from "expo-image";
import React, { useEffect } from "react";
import {
  Pressable,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import type { PickedMediaAsset, Spot } from "../../app/types";
import { PICTURE_COPY } from "../../i18n/pictureCopy";
import {
  mediaKindForAsset,
  mediaMimeTypeForAsset,
  mediaUrlFor,
  spotMediaFor,
} from "../../lib/media";
import { cachedMediaSource, stableMediaCacheKey } from "../../lib/mediaUrl";
import { copyOrOriginal } from "../../lib/imageSizes";

type MediaStyle = StyleProp<ViewStyle>;

function SpotVideo({
  accessibilityLabel,
  paused = false,
  style,
  uri,
}: {
  accessibilityLabel: string;
  paused?: boolean;
  style: MediaStyle;
  uri: string;
}) {
  const player = useVideoPlayer({ uri }, (instance) => {
    instance.loop = false;
    instance.showNowPlayingNotification = false;
    instance.staysActiveInBackground = false;
  });

  useEffect(() => {
    if (paused) player.pause();
  }, [paused, player]);

  return (
    <VideoView
      accessibilityLabel={accessibilityLabel}
      contentFit="contain"
      fullscreenOptions={{ enable: true }}
      nativeControls
      player={player}
      style={style}
    />
  );
}

function MediaValue({
  kind,
  language = "pl",
  onImagePress,
  paused,
  style,
  uri,
}: {
  kind: "image" | "video";
  language?: "en" | "pl";
  onImagePress?: () => void;
  paused?: boolean;
  style: MediaStyle;
  uri: string;
}) {
  if (kind === "video") {
    return (
      <SpotVideo
        accessibilityLabel={PICTURE_COPY[language].postVideo}
        paused={paused}
        style={style}
        uri={uri}
      />
    );
  }
  const image = (
    <Image
      accessibilityIgnoresInvertColors
      accessibilityLabel={PICTURE_COPY[language].postImage}
      cachePolicy="memory-disk"
      contentFit="cover"
      recyclingKey={stableMediaCacheKey(uri)}
      source={cachedMediaSource(uri)}
      style={style as StyleProp<ImageStyle>}
    />
  );
  return onImagePress ? <Pressable onPress={onImagePress}>{image}</Pressable> : image;
}

export function SpotMedia({
  language,
  onImagePress,
  paused,
  spot,
  style,
}: {
  language?: "en" | "pl";
  onImagePress?: () => void;
  paused?: boolean;
  spot: Pick<Spot, "imageUrl" | "imageMediumUrl" | "mediaKind" | "mediaMime" | "mediaUrl">;
  style: MediaStyle;
}) {
  const media = spotMediaFor(spot);
  // A phone draws a post photo at most the screen wide: the 1080 px copy.
  const uri = mediaUrlFor(
    media?.kind === "image" ? copyOrOriginal(media.url, spot.imageMediumUrl) : media?.url,
  );
  return media && uri ? (
    <MediaValue
      kind={media.kind}
      language={language}
      onImagePress={onImagePress}
      paused={paused}
      style={style}
      uri={uri}
    />
  ) : null;
}

export function PickedMediaPreview({
  asset,
  language,
  style,
}: {
  asset: PickedMediaAsset;
  language?: "en" | "pl";
  style: MediaStyle;
}) {
  const kind = mediaKindForAsset(asset);
  const mimeType = mediaMimeTypeForAsset(asset);
  return kind && mimeType ? (
    <MediaValue kind={kind} language={language} style={style} uri={asset.uri} />
  ) : null;
}
