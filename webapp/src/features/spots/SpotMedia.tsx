import { useState } from "react";
import { mdiImageOffOutline } from "@mdi/js";

import type { AppLanguage, PickedMediaAsset, Spot } from "@shared/app/types";
import { PICTURE_COPY } from "@shared/i18n/pictureCopy";
import { spotImage, spotPictureCount } from "@shared/lib/imageSizes";

import {
  mediaKindForAsset,
  mediaUrlFor,
  photoRatioStyle,
  responsiveImageFor,
  showWhileLoading,
  sizesFor,
  spotMediaFor,
  type ImageBox,
} from "../../lib/media";
import { MdiIcon } from "../../ui/MdiIcon";

type ResponsiveImage = NonNullable<ReturnType<typeof responsiveImageFor>>;

function MediaValue({
  kind,
  language,
  uri,
  className,
  onImagePress,
  opened,
  paused,
  picture,
  pictureCount = 1,
  preview,
  sizes,
}: {
  kind: "image" | "video";
  language: AppLanguage;
  uri: string;
  className: string;
  onImagePress?: (uri: string) => void;
  opened?: boolean;
  paused?: boolean;
  picture?: ResponsiveImage | null;
  pictureCount?: number;
  preview?: string | null;
  sizes?: string;
}) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  if (kind === "video") {
    return (
      <video
        className={className}
        src={uri}
        controls
        preload="metadata"
        playsInline
        aria-label={PICTURE_COPY[language].postVideo}
        ref={(node) => {
          if (node && paused) node.pause();
        }}
      />
    );
  }
  const alt = PICTURE_COPY[language].postImage;
  const image = failedUri === uri ? (
    <span className={`${className} media-failed`} role="img" aria-label={alt}>
      <MdiIcon path={mdiImageOffOutline} size={28} />
    </span>
  ) : (
    <img
      className={className}
      src={picture?.src ?? uri}
      srcSet={picture?.srcSet}
      sizes={picture?.srcSet ? sizes : undefined}
      width={picture?.width}
      height={picture?.height}
      alt={alt}
      loading={opened ? "eager" : "lazy"}
      fetchPriority={opened ? "high" : undefined}
      style={opened ? photoRatioStyle(picture ?? null) : undefined}
      ref={opened ? showWhileLoading(preview) : undefined}
      onError={() => setFailedUri(uri)}
    />
  );
  const more = pictureCount > 1;
  return onImagePress ? (
    <button type="button" className={`media-press${more ? " has-more" : ""}`} onClick={() => onImagePress(uri)}>
      {image}
      {more ? (
        <span className="picture-count" aria-label={PICTURE_COPY[language].count(pictureCount)}>
          1/{pictureCount}
        </span>
      ) : null}
    </button>
  ) : (
    image
  );
}

export function SpotMedia({
  spot,
  language,
  className,
  onImagePress,
  opened,
  paused,
  boxes,
}: {
  spot: Pick<
    Spot,
    | "pictures"
    | "imageUrl"
    | "mediaKind"
    | "mediaMime"
    | "mediaUrl"
    | "imageThumbUrl"
    | "imageMediumUrl"
    | "imageWidth"
    | "imageHeight"
  >;
  language: AppLanguage;
  className: string;
  onImagePress?: (uri: string) => void;
  // The main photo of an open post: loaded first, its box sized before it
  // loads, and the card's small copy shown until it does.
  opened?: boolean;
  paused?: boolean;
  // Where the photo is drawn, for picking a copy; the viewer gets the original.
  boxes: readonly ImageBox[];
}) {
  const media = spotMediaFor(spot);
  const uri = mediaUrlFor(media?.url);
  const image = media?.kind === "image" ? spotImage(spot, media.url) : null;
  const picture = responsiveImageFor(image, 480);
  const sizes = sizesFor(boxes, image);
  const pictureCount = media?.kind === "image" ? spotPictureCount(spot) : 1;
  return media && uri ? (
    <MediaValue
      kind={media.kind}
      language={language}
      uri={uri}
      className={className}
      onImagePress={onImagePress}
      opened={opened}
      paused={paused}
      picture={picture}
      pictureCount={pictureCount}
      preview={opened ? mediaUrlFor(image?.thumb) : null}
      sizes={sizes}
    />
  ) : null;
}

export function PickedMediaPreview({
  asset,
  language,
  className,
}: {
  asset: PickedMediaAsset;
  language: AppLanguage;
  className: string;
}) {
  const kind = mediaKindForAsset(asset);
  return kind ? (
    <MediaValue kind={kind} language={language} uri={asset.uri} className={className} />
  ) : null;
}
