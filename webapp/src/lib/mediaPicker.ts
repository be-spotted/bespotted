import type { PickedMediaAsset } from "@shared/app/types";
import type { MediaValidationError } from "@shared/lib/mediaValidation";
import { registerPickedFile, releasePickedFile, validatePickedMediaAsset } from "./media";
import { shrinkPicture } from "./pictureShrink";

export type MediaPickerError = MediaValidationError | "permission_denied";
export type MediaPickerResult = {
  asset: PickedMediaAsset | null;
  error: MediaPickerError | null;
};

const videoDurationMs = (uri: string) =>
  new Promise<number | null>((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () =>
      resolve(Number.isFinite(video.duration) ? Math.round(video.duration * 1000) : null);
    video.onerror = () => resolve(null);
    video.src = uri;
  });

const chooseFiles = (accept: string, { capture, multiple }: { capture?: "environment"; multiple?: boolean } = {}) =>
  new Promise<File[]>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = !!multiple;
    if (capture) input.setAttribute("capture", capture);
    input.addEventListener("change", () => resolve(Array.from(input.files ?? [])), {
      once: true,
    });
    input.addEventListener("cancel", () => resolve([]), { once: true });
    input.click();
  });

const chooseFile = async (accept: string, capture?: "environment") =>
  (await chooseFiles(accept, { capture }))[0] ?? null;

// A large photo is made smaller first (pictureShrink).
const preparedAsset = async (file: File) =>
  assetFromFile(file.type.startsWith("image/") ? await shrinkPicture(file) : file);

const assetFromFile = async (file: File): Promise<PickedMediaAsset> => {
  const uri = registerPickedFile(file);
  const video = file.type.startsWith("video/");
  return {
    uri,
    fileName: file.name,
    fileSize: file.size,
    mimeType: file.type || undefined,
    type: video ? "video" : "image",
    duration: video ? await videoDurationMs(uri) : null,
  };
};

const pickWith = async (
  accept: string,
  capture?: "environment",
): Promise<MediaPickerResult> => {
  const file = await chooseFile(accept, capture);
  if (!file) return { asset: null, error: null };
  const asset = await preparedAsset(file);
  return { asset, error: validatePickedMediaAsset(asset) };
};

const SPOT_MEDIA_TYPES = "image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/x-m4v";
const PICTURE_TYPES = "image/jpeg,image/png,image/webp";

export const pickSpotMediaFromLibrary = () => pickWith(SPOT_MEDIA_TYPES);

export const takeSpotPhotoWithCamera = () => pickWith(PICTURE_TYPES, "environment");

export type PicturesPickerResult = {
  assets: PickedMediaAsset[];
  error: MediaPickerError | null;
};

// Picked photos take a while to shrink after the picker closes, and a post
// must not go out before they are in it.
let preparing = 0;
const preparingListeners = new Set<() => void>();
const setPreparing = (step: 1 | -1) => {
  preparing += step;
  preparingListeners.forEach((listener) => listener());
};
export const picturesPreparing = () => preparing > 0;
export const subscribePicturesPreparing = (listener: () => void) => {
  preparingListeners.add(listener);
  return () => {
    preparingListeners.delete(listener);
  };
};

// Several pictures, or one video, for a post that takes up to `room` more
// files. The first problem is reported and the files that have one are left out.
export const pickSpotPictures = async (
  room: number,
  { camera = false, picturesOnly = false } = {},
): Promise<PicturesPickerResult> => {
  const files = await chooseFiles(picturesOnly || camera ? PICTURE_TYPES : SPOT_MEDIA_TYPES, {
    capture: camera ? "environment" : undefined,
    multiple: !camera && room > 1,
  });
  const assets: PickedMediaAsset[] = [];
  let error: MediaPickerError | null = null;
  if (files.length) setPreparing(1);
  try {
    for (const file of files) {
      const asset = await preparedAsset(file);
      const problem = validatePickedMediaAsset(asset);
      if (!problem) {
        assets.push(asset);
        continue;
      }
      error ??= problem;
      releasePickedFile(asset.uri);
    }
  } finally {
    if (files.length) setPreparing(-1);
  }
  return { assets, error };
};

// A phone photo is often above the 10 MB a profile picture may have, so
// pickWith makes it smaller before that check and the crop dialog.
export const pickProfileImage = () => pickWith(PICTURE_TYPES);
