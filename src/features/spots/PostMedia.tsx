import React from "react";
import { Pressable, type GestureResponderEvent } from "react-native";
import { useSafeAreaFrame } from "react-native-safe-area-context";

import type { AppLanguage, Spot } from "../../app/types";
import { PICTURE_COPY } from "../../i18n/pictureCopy";
import { spotImage, spotPictures } from "../../lib/imageSizes";
import { spotMediaFor } from "../../lib/media";
import { radius, space } from "../../ui/tokens/webTokens";
import { FeedPicture } from "../map/view/FeedPicture";
import { PostCarousel } from "./PostCarousel";
import { DETAIL_VIDEO_HEIGHT, carouselBox, detailMediaMaxHeight, singlePhotoBox } from "./postMediaBox";
import { SpotMedia } from "./SpotMedia";
import { mediaColors } from "../../ui/tokens/fixedColors";

type PostMediaSpot = Pick<
  Spot,
  | "imageUrl"
  | "imageSmallUrl"
  | "imageThumbUrl"
  | "imageMediumUrl"
  | "imageWidth"
  | "imageHeight"
  | "mediaKind"
  | "mediaMime"
  | "mediaUrl"
  | "pictures"
>;

const MEDIA_BACKGROUND = mediaColors.backdrop;

// The open post's media in a box reserved before it loads: several pictures
// page in the carousel, one photo keeps its own shape, a video is the 270px
// box. A tap on a photo reports which one; the open post decides whether it
// was half of a double tap or opens the photo viewer.
export function PostMedia({
  spot,
  language,
  columnWidth,
  paused,
  onPhotoPress,
}: {
  spot: PostMediaSpot;
  language: AppLanguage;
  columnWidth: number;
  // The post closed: its video stops (the post is kept while hidden).
  paused?: boolean;
  onPhotoPress: (event: GestureResponderEvent, index: number) => void;
}) {
  const { height: screenHeight } = useSafeAreaFrame();
  const maxHeight = detailMediaMaxHeight(screenHeight);
  const pictures = spotPictures(spot);
  const alt = PICTURE_COPY[language].postImage;

  if (pictures.length > 1) {
    return (
      <PostCarousel
        key={pictures.map((picture) => picture.original).join("|")}
        pictures={pictures}
        language={language}
        box={carouselBox(pictures, columnWidth, maxHeight)}
        onPress={onPhotoPress}
      />
    );
  }
  const media = spotMediaFor(spot);
  if (!media) return null;
  if (media.kind === "video") {
    return (
      <SpotMedia
        language={language}
        paused={paused}
        spot={spot}
        style={{ marginTop: space[4], width: columnWidth, height: DETAIL_VIDEO_HEIGHT, borderRadius: radius.lg, backgroundColor: MEDIA_BACKGROUND, overflow: "hidden" }}
      />
    );
  }
  const image = spotImage(spot, media.url);
  if (!image) return null;
  const box = singlePhotoBox(image, columnWidth, maxHeight);
  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={alt}
      onPress={(event) => onPhotoPress(event, 0)}
      style={{ marginTop: space[4], alignSelf: "flex-start", borderRadius: radius.lg, overflow: "hidden" }}
    >
      <FeedPicture image={image} width={box.width} height={box.height} label={alt} preview />
    </Pressable>
  );
}
