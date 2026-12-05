import type { PickedMediaAsset } from "../../app/types";
import { mediaKindForAsset } from "../../lib/mediaValidation";

export const isVideoAsset = (asset: PickedMediaAsset | null) => !!asset && mediaKindForAsset(asset) === "video";

// The composer's photo row: up to the server's number of pictures, or one
// video. The first picture is the draft's media, the rest its extra pictures,
// so the shared publish code sends them in this order.
export function composerPictureRow(mediaAsset: PickedMediaAsset | null, extraPictures: PickedMediaAsset[]) {
  const video = isVideoAsset(mediaAsset) ? mediaAsset : null;
  const pictures = mediaAsset && !video ? [mediaAsset, ...extraPictures] : [];
  return { video, pictures };
}

// With one picture allowed, a new file replaces the old one as before.
export const pictureRoom = (limit: number, count: number) => (limit > 1 ? limit - count : 1);

export const picturesFull = (limit: number, count: number) => limit > 1 && count >= limit;

export type PictureAddPlan =
  | { kind: "video"; asset: PickedMediaAsset }
  | { kind: "videoAlone"; released: PickedMediaAsset[] }
  | { kind: "pictures"; next: PickedMediaAsset[] | null; released: PickedMediaAsset[]; tooMany: boolean };

export function planPictureAdd(
  assets: PickedMediaAsset[],
  pictures: PickedMediaAsset[],
  limit: number,
): PictureAddPlan | null {
  const videos = assets.filter((asset) => isVideoAsset(asset));
  if (videos.length) {
    const alone = assets.length === 1 && !pictures.length;
    if (alone) return { kind: "video", asset: videos[0] };
    return { kind: "videoAlone", released: assets };
  }
  if (!assets.length) return null;
  const room = limit - pictures.length;
  const taken = assets.slice(0, Math.max(0, room));
  return {
    kind: "pictures",
    // A picture replaces a video, as one picked file always replaced another.
    next: taken.length ? [...pictures, ...taken] : null,
    released: assets.slice(taken.length),
    tooMany: taken.length < assets.length,
  };
}

export function movePicture(pictures: PickedMediaAsset[], index: number, step: -1 | 1): PickedMediaAsset[] | null {
  const target = index + step;
  if (target < 0 || target >= pictures.length) return null;
  const next = [...pictures];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export const removePicture = (pictures: PickedMediaAsset[], index: number) =>
  pictures.filter((_, at) => at !== index);

export const droppedPictureUris = (held: string[], current: string[]) =>
  held.filter((uri) => !current.includes(uri));
