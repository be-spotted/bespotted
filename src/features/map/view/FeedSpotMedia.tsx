import React, { useSyncExternalStore } from "react";
import { Pressable, View, type GestureResponderEvent } from "react-native";

import type { AppLanguage, Spot } from "../../../app/types";
import { PICTURE_COPY } from "../../../i18n/pictureCopy";
import { spotPictures } from "../../../lib/imageSizes";
import { mediaUrlFor, spotMediaFor } from "../../../lib/media";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { radius, space } from "../../../ui/tokens/webTokens";
import { SpotMedia } from "../../spots/SpotMedia";
import { feedPhotoBox } from "../feed/feedPhotoBox";
import type { FeedVideoGate } from "../feed/feedVideoGate";
import { FeedPicture, PictureCount } from "./FeedPicture";
import { mediaColors } from "../../../ui/tokens/fixedColors";

type FeedSpotMediaProps = {
  gate: FeedVideoGate;
  language: AppLanguage;
  // The row's content column: the photo is at most this wide.
  columnWidth: number;
  onPress: (event: GestureResponderEvent) => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  paused: boolean;
  spot: Pick<
    Spot,
    "id" | "pictures" | "imageUrl" | "imageSmallUrl" | "imageThumbUrl" | "imageMediumUrl" | "imageWidth" | "imageHeight" | "mediaKind" | "mediaMime" | "mediaUrl"
  >;
};

const frame = { marginTop: space[3], borderRadius: radius.lg, borderWidth: 1, overflow: "hidden" } as const;
// A photo needs no clip: it rounds itself inside the 1dp border (FeedPicture).
const photoFrame = { marginTop: space[3], borderRadius: radius.lg, borderWidth: 1 } as const;
const PHOTO_CORNER = radius.lg - 1;

// A press on a video is the player's: the row neither tints nor opens.
const claimTouch = () => true;

// Every mounted video owns a prepared native player that buffers on its own, so
// rows far from the viewport hold a same-sized black box instead.
function GatedFeedVideo({ gate, spot, language, paused, columnWidth }: FeedSpotMediaProps) {
  const { colors } = useUiTheme();
  const open = useSyncExternalStore(gate.subscribe, () => gate.isOpen(spot.id));
  const covered = useSyncExternalStore(gate.subscribe, gate.isPaused);
  const box = feedPhotoBox(columnWidth);
  const style = [frame, { ...box, borderColor: colors.border, backgroundColor: mediaColors.backdrop }];
  return (
    <View onStartShouldSetResponder={claimTouch}>
      {open ? <SpotMedia spot={spot} language={language} paused={paused || covered} style={style} /> : <View style={style} />}
    </View>
  );
}

// The post's photo, its first picture with "1/3" when it has more, or its
// video. A tap on the photo opens the post (the photo viewer lives there).
export function FeedSpotMedia(props: FeedSpotMediaProps) {
  const { colors } = useUiTheme();
  const { spot, language, columnWidth, onPress, onPressIn, onPressOut } = props;
  const media = spotMediaFor(spot);
  if (media?.kind === "video" && mediaUrlFor(media.url)) return <GatedFeedVideo {...props} />;
  const pictures = media?.kind === "image" ? spotPictures(spot) : [];
  const first = pictures[0];
  if (!first) return null;
  const box = feedPhotoBox(columnWidth - 2, first);
  const copy = PICTURE_COPY[language];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={pictures.length > 1 ? `${copy.postImage}, ${copy.count(pictures.length)}` : copy.postImage}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={[photoFrame, { alignSelf: "flex-start", borderColor: colors.border, backgroundColor: mediaColors.backdrop }]}
    >
      <FeedPicture image={first} width={box.width} height={box.height} label={copy.postImage} corner={PHOTO_CORNER} />
      {pictures.length > 1 ? <PictureCount count={pictures.length} /> : null}
    </Pressable>
  );
}
