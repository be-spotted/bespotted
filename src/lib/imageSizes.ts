import type { Spot } from "../app/types";

// The copies the server stores next to every picture
// (backend/src/media_variants.rs). A copy that is not made yet answers with
// its original, so any of them is always safe to load. Drawing stops at the
// medium copy: a full picture costs phones memory they do not have, so only
// the photo viewer loads the original.
export const SMALL_COPY_SHORT_SIDE = 160;
export const THUMB_COPY_LONG_SIDE = 320;
// A medium copy fits a portrait phone screen: 1080 wide and 1440 tall.
export const MEDIUM_COPY_WIDTH = 1080;
export const MEDIUM_COPY_HEIGHT = 1440;
export const ORIGINAL_LONG_SIDE = 2048;

export type SizedImage = {
  original: string;
  small?: string | null;
  thumb?: string | null;
  medium?: string | null;
  width?: number | null;
  height?: number | null;
};

type SpotImageFields = Pick<
  Spot,
  | "imageUrl"
  | "imageSmallUrl"
  | "imageThumbUrl"
  | "imageMediumUrl"
  | "imageWidth"
  | "imageHeight"
>;

const filled = (value?: string | null) => value?.trim() || null;

// The post's picture (a photo, or a video's poster) with its copies.
export const spotImage = (spot: SpotImageFields, original = spot.imageUrl): SizedImage | null => {
  const url = filled(original);
  if (!url) return null;
  return {
    original: url,
    small: filled(spot.imageSmallUrl),
    thumb: filled(spot.imageThumbUrl),
    medium: filled(spot.imageMediumUrl),
    width: spot.imageWidth,
    height: spot.imageHeight,
  };
};

// The picture to draw when its longer side takes `pixels` device pixels: the
// smallest copy that still covers them, at most the medium one. A copy fills
// a box only if the box is square-ish, which is how avatars, pins and cards
// draw them.
export const imageCopyFor = (image: SizedImage, pixels: number) => {
  if (pixels <= SMALL_COPY_SHORT_SIDE && image.small) return image.small;
  if (pixels <= THUMB_COPY_LONG_SIDE && image.thumb) return image.thumb;
  return image.medium || image.original;
};

// A picture's copies from the largest, for a view that draws the original
// and needs something stored to show when the original does not load.
export const smallerCopies = (image: SizedImage) =>
  [...new Set([image.medium, image.thumb, image.small].flatMap((copy) => filled(copy) ?? []))].filter((copy) => copy !== image.original);

// A copy where the server sent one; an older backend sends only the original.
export const copyOrOriginal = (original?: string | null, copy?: string | null) =>
  filled(original) ? (filled(copy) ?? filled(original)) : null;

export type ImageCandidate = { url: string; width: number };

// Each copy with its width in pixels, for srcset. Without a stored size the
// picture is taken as landscape, so a portrait one may get a larger copy. The
// original is a candidate only when the server sent no medium copy (an older
// backend).
export const imageCandidates = (image: SizedImage): ImageCandidate[] => {
  const { width, height } = image;
  const known = !!width && !!height && width > 0 && height > 0;
  const widthWithin = (boxWidth: number, boxHeight: number) =>
    known
      ? Math.max(1, Math.round(width * Math.min(1, boxWidth / width, boxHeight / height)))
      : boxWidth;
  const candidates: ImageCandidate[] = [];
  const add = (url: string | null | undefined, candidateWidth: number) => {
    if (!url || candidates.some((candidate) => candidate.width >= candidateWidth)) return;
    candidates.push({ url, width: candidateWidth });
  };
  add(image.thumb, widthWithin(THUMB_COPY_LONG_SIDE, THUMB_COPY_LONG_SIDE));
  add(image.medium, widthWithin(MEDIUM_COPY_WIDTH, MEDIUM_COPY_HEIGHT));
  if (!image.medium) add(image.original, known ? width : ORIGINAL_LONG_SIDE);
  return candidates;
};

type SpotPictureFields = SpotImageFields & Pick<Spot, "pictures" | "mediaKind">;

// Every picture of a post in order. A backend from before several pictures
// sends no list, so a photo post is its one picture.
export const spotPictures = (spot: SpotPictureFields): SizedImage[] => {
  const pictures = (spot.pictures ?? [])
    .filter((picture) => filled(picture.url))
    .map((picture) => ({
      original: picture.url,
      small: filled(picture.smallUrl),
      thumb: filled(picture.thumbUrl),
      medium: filled(picture.mediumUrl),
      width: picture.width,
      height: picture.height,
    }));
  if (pictures.length) return pictures;
  const single = spot.mediaKind === "video" ? null : spotImage(spot);
  return single ? [single] : [];
};

export const spotPictureCount = (spot: SpotPictureFields) =>
  spot.pictures?.length ?? (spot.mediaKind === "video" || !filled(spot.imageUrl) ? 0 : 1);
