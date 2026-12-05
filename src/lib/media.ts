import { File } from "expo-file-system";

import type { PickedImageAsset, PickedMediaAsset } from "../app/types";
import { API_URL } from "./config";
import { resolveMediaUrl } from "./mediaUrl";
import {
  mediaKindForAsset,
  mediaMimeTypeForAsset,
  validateMediaAsset,
} from "./mediaValidation";

export {
  MAX_IMAGE_UPLOAD_BYTES,
  MAX_VIDEO_DURATION_MS,
  MAX_VIDEO_UPLOAD_BYTES,
  mediaKindForAsset,
  mediaMimeTypeForAsset,
  spotMediaFor,
  validateMediaAsset,
} from "./mediaValidation";
export { externalAvatarUrlForForm } from "./mediaUrl";

export const mediaUrlFor = (value?: string | null) =>
  resolveMediaUrl(value, API_URL);
export const imageExtensionForMimeType = (mimeType: string) => {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  return "jpg";
};
export const imageMimeTypeForAsset = (asset: PickedImageAsset) => {
  const explicit = asset.mimeType?.trim().toLowerCase();
  if (explicit?.startsWith("image/")) return explicit;
  const uri = asset.uri.split("?")[0]?.toLowerCase() ?? "";
  if (uri.endsWith(".png")) return "image/png";
  if (uri.endsWith(".webp")) return "image/webp";
  if (uri.endsWith(".gif")) return "image/gif";
  return "image/jpeg";
};
export const imageFileNameForAsset = (
  asset: PickedImageAsset,
  fallbackBaseName: string,
  mimeType: string,
) => {
  const extension = imageExtensionForMimeType(mimeType);
  const rawName = asset.fileName?.split(/[\\/]/).pop()?.trim();
  const base = (rawName || `${fallbackBaseName}.${extension}`)
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 96);
  const withName = base || `${fallbackBaseName}.${extension}`;
  return /\.[a-zA-Z0-9]{2,5}$/.test(withName)
    ? withName
    : `${withName}.${extension}`;
};
export const imageBlobForForm = async (
  asset: PickedImageAsset,
  fallbackBaseName: string,
) => {
  const file = new File(asset.uri);
  const mimeType = imageMimeTypeForAsset(asset);
  const fileType = file.type?.toLowerCase();
  const blob =
    fileType?.startsWith("image/") && fileType === mimeType
      ? file
      : new Blob([await file.arrayBuffer()], { type: mimeType });
  return {
    blob,
    fileName: imageFileNameForAsset(asset, fallbackBaseName, mimeType),
  };
};

const mediaExtensionForMimeType = (mimeType: string) => {
  if (mimeType === "image/jpeg") return "jpg";
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  if (mimeType === "video/quicktime") return "mov";
  if (mimeType === "video/x-m4v") return "m4v";
  return "mp4";
};

const mediaFileNameForAsset = (
  asset: PickedMediaAsset,
  fallbackBaseName: string,
  mimeType: string,
) => {
  const extension = mediaExtensionForMimeType(mimeType);
  const rawName = asset.fileName?.split(/[\\/]/).pop()?.trim();
  const base = (rawName || `${fallbackBaseName}.${extension}`)
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 96);
  const withName = base || `${fallbackBaseName}.${extension}`;
  return /\.[a-zA-Z0-9]{2,5}$/.test(withName)
    ? withName
    : `${withName}.${extension}`;
};

export const validatePickedMediaAsset = (asset: PickedMediaAsset) => {
  const file = new File(asset.uri);
  return validateMediaAsset(asset, asset.fileSize ?? file.size);
};

export const mediaBlobForForm = async (
  asset: PickedMediaAsset,
  fallbackBaseName: string,
) => {
  const file = new File(asset.uri);
  const validationError = validateMediaAsset(asset, asset.fileSize ?? file.size);
  const kind = mediaKindForAsset(asset);
  const mimeType = mediaMimeTypeForAsset(asset);
  if (validationError || !kind || !mimeType) {
    throw new Error(`Invalid media asset: ${validationError ?? "media_unsupported"}`);
  }
  const fileType = file.type?.split(";", 1)[0]?.trim().toLowerCase();
  const blob =
    fileType === mimeType
      ? file
      : new Blob([await file.arrayBuffer()], { type: mimeType });
  return {
    blob,
    fileName: mediaFileNameForAsset(asset, fallbackBaseName, mimeType),
    kind,
    mimeType,
  };
};
