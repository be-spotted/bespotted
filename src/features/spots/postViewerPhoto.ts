import type { AppLanguage, Spot } from "../../app/types";
import { PICTURE_COPY } from "../../i18n/pictureCopy";
import { smallerCopies, spotPictures } from "../../lib/imageSizes";
import { mediaUrlFor } from "../../lib/media";
import type { ViewerPhoto } from "../../ui/overlays/PhotoViewer";

export type ViewerPhotoSpot = Pick<
  Spot,
  "pictures" | "imageUrl" | "imageSmallUrl" | "imageThumbUrl" | "imageMediumUrl" | "imageWidth" | "imageHeight" | "mediaKind"
>;

// What the photo viewer shows for a post: every picture's original, in order,
// starting at `index`, with its smaller copies for when the original does not
// load. A post without photos has nothing to show.
export function postViewerPhoto(spot: ViewerPhotoSpot, language: AppLanguage, index = 0): ViewerPhoto | null {
  const shown = spotPictures(spot).flatMap((picture) => {
    const original = mediaUrlFor(picture.original);
    if (!original) return [];
    return [{ original, copies: smallerCopies(picture).flatMap((copy) => mediaUrlFor(copy) ?? []) }];
  });
  if (!shown.length) return null;
  return {
    sources: shown.map((picture) => picture.original),
    copies: shown.map((picture) => picture.copies),
    index: Math.min(Math.max(0, index), shown.length - 1),
    alt: PICTURE_COPY[language].postImage,
    language,
  };
}
