import { imageCopyFor, spotImage, spotPictures, type SizedImage } from "../../lib/imageSizes";
import { spotMediaFor, type SpotMediaMetadata } from "../../lib/mediaValidation";

// spotDetail.css: the open post's media is at most min(60% of the screen,
// 510px) tall; a video is a 270px black box.
export const DETAIL_MEDIA_MAX_HEIGHT = 510;
export const DETAIL_MEDIA_SCREEN_SHARE = 0.6;
export const DETAIL_VIDEO_HEIGHT = 270;
// PostCarousel.tsx: the row keeps one height for the whole post, that of its
// tallest picture, between 16:9 and 4:5, so a swipe never moves what is under it.
export const CAROUSEL_WIDEST = 9 / 16;
export const CAROUSEL_TALLEST = 5 / 4;
// An older backend sends no picture size: the box is reserved at 4:3 and the
// photo fits inside it, so nothing moves when it arrives.
export const UNKNOWN_RATIO = 3 / 4;

export type MediaBox = { width: number; height: number };

const ratioOf = (picture: Pick<SizedImage, "width" | "height"> | null | undefined) =>
  picture?.width && picture.height && picture.width > 0 && picture.height > 0 ? picture.height / picture.width : null;

export const detailMediaMaxHeight = (screenHeight: number) =>
  Math.min(DETAIL_MEDIA_MAX_HEIGHT, Math.round(screenHeight * DETAIL_MEDIA_SCREEN_SHARE));

export function reservedRatio(pictures: readonly Pick<SizedImage, "width" | "height">[]) {
  const ratios = pictures.map(ratioOf).filter((ratio): ratio is number => ratio !== null);
  const tallest = ratios.length ? Math.max(...ratios) : 1;
  return Math.min(CAROUSEL_TALLEST, Math.max(CAROUSEL_WIDEST, tallest));
}

export const carouselBox = (
  pictures: readonly Pick<SizedImage, "width" | "height">[],
  columnWidth: number,
  maxHeight: number,
): MediaBox => ({
  width: columnWidth,
  height: Math.round(Math.min(maxHeight, columnWidth * reservedRatio(pictures))),
});

// One photo keeps its own shape: the column wide, or narrower when the height
// cap stops it, starting at the left edge (spotDetail.css img.detail-media).
export function singlePhotoBox(
  picture: Pick<SizedImage, "width" | "height"> | null | undefined,
  columnWidth: number,
  maxHeight: number,
): MediaBox {
  const ratio = ratioOf(picture);
  if (ratio === null) return { width: columnWidth, height: Math.round(Math.min(maxHeight, columnWidth * UNKNOWN_RATIO)) };
  const height = Math.min(maxHeight, columnWidth * ratio);
  return { width: Math.round(height / ratio), height: Math.round(height) };
}

// PostDetailBody.tsx: the open post's column, the screen less its sides.
export const DETAIL_SIDE = 18;

// The copy of the first photo the open post draws on this screen (PostMedia,
// PostCarousel and FeedPicture pick it the same way), or null for no photo.
export function detailFirstPhotoCopy(
  spot: Parameters<typeof spotPictures>[0] & Parameters<typeof spotImage>[0] & SpotMediaMetadata,
  screen: { width: number; height: number; scale: number },
) {
  const columnWidth = screen.width - DETAIL_SIDE * 2;
  const maxHeight = detailMediaMaxHeight(screen.height);
  const pixelsFor = (box: MediaBox) => Math.round(Math.max(box.width, box.height) * screen.scale);
  const pictures = spotPictures(spot);
  if (pictures.length > 1) return imageCopyFor(pictures[0], pixelsFor(carouselBox(pictures, columnWidth, maxHeight)));
  const media = spotMediaFor(spot);
  if (media?.kind !== "image") return null;
  const image = spotImage(spot, media.url);
  return image ? imageCopyFor(image, pixelsFor(singlePhotoBox(image, columnWidth, maxHeight))) : null;
}
