import type { Spot } from "@shared/app/types";
import { spotImage, spotPictures } from "@shared/lib/imageSizes";

import { responsiveImageFor, sizesFor, spotMediaFor, type ImageBox } from "../../lib/media";

// spotDetail.css: the panel wide and at most min(60vh, 510px) tall.
export const DETAIL_PHOTO_BOXES: readonly ImageBox[] = [
  { media: "(max-width: 899px)", width: "calc(100vw - 36px)", maxHeight: 510 },
  { width: "calc(50vw - 120px)", maxHeight: 510 },
];

const savesData = () => {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !!connection?.saveData || /2g/.test(connection?.effectiveType ?? "");
};

// Starts loading the first photo of the open post when a finger lands on a
// post, so it is often there by the time the tap opens it. A swipe starts it
// too, so not when the person saves data. Same srcset and sizes as the open
// post, so the browser picks the same copy.
export function preloadDetailPhoto(spot: Spot) {
  if (savesData()) return;
  const media = spotMediaFor(spot);
  if (media?.kind !== "image") return;
  const pictures = spotPictures(spot);
  const image = pictures.length > 1 ? pictures[0] : spotImage(spot, media.url);
  const picture = responsiveImageFor(image, 480);
  if (!picture) return;
  const preload = new Image();
  preload.fetchPriority = "high";
  if (picture.srcSet) {
    preload.sizes = sizesFor(DETAIL_PHOTO_BOXES, image);
    preload.srcset = picture.srcSet;
  }
  preload.src = picture.src;
}
