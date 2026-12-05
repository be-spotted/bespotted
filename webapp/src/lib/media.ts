import type { CSSProperties } from "react";
import type { PickedImageAsset, PickedMediaAsset } from "@shared/app/types";
import { imageCandidates, imageCopyFor, type SizedImage } from "@shared/lib/imageSizes";
import { canvasMediaUrl, resolveMediaUrl } from "@shared/lib/mediaUrl";
import {
  mediaKindForAsset,
  mediaMimeTypeForAsset,
  validateMediaAsset,
} from "@shared/lib/mediaValidation";
import { API_URL } from "./config";

export {
  MAX_IMAGE_UPLOAD_BYTES,
  MAX_VIDEO_DURATION_MS,
  MAX_VIDEO_UPLOAD_BYTES,
  mediaKindForAsset,
  mediaMimeTypeForAsset,
  spotMediaFor,
  validateMediaAsset,
} from "@shared/lib/mediaValidation";
export { externalAvatarUrlForForm } from "@shared/lib/mediaUrl";

// Picked files live in memory under their object URL, the web stand-in for
// the native file:// URI that expo-file-system reads on the phone.
const pickedFiles = new Map<string, File>();

export const registerPickedFile = (file: File) => {
  const uri = URL.createObjectURL(file);
  pickedFiles.set(uri, file);
  return uri;
};

export const releasePickedFile = (uri: string | null | undefined) => {
  if (!uri || !pickedFiles.has(uri)) return;
  URL.revokeObjectURL(uri);
  pickedFiles.delete(uri);
};

const fileFor = (uri: string) => {
  const file = pickedFiles.get(uri);
  if (!file) throw new Error("Invalid media asset: media_unsupported");
  return file;
};

export const mediaUrlFor = (value?: string | null) => {
  const raw = value?.trim();
  if (raw?.startsWith("blob:")) return raw;
  return resolveMediaUrl(value, API_URL);
};

export const canvasMediaUrlFor = (value?: string | null) =>
  canvasMediaUrl(mediaUrlFor(value), API_URL);

// The copy to load for a box whose longer side is `cssPixels`, at 2x.
export const imageUrlFor = (image: SizedImage | null, cssPixels: number) =>
  image ? mediaUrlFor(imageCopyFor(image, cssPixels * 2)) : null;

// Where a photo is drawn: up to `width` (a CSS length) and, when given, no
// taller than `maxHeight` px, which narrows a tall photo. The last box has no
// media condition.
export type ImageBox = { media?: string; width: string; maxHeight?: number };

export const sizesFor = (boxes: readonly ImageBox[], image: SizedImage | null) =>
  boxes
    .map(({ media, width, maxHeight }) => {
      const capped =
        maxHeight && image?.width && image.height
          ? `min(${width}, ${Math.round((maxHeight * image.width) / image.height)}px)`
          : width;
      return media ? `${media} ${capped}` : capped;
    })
    .join(", ");

// Attributes for an <img> the browser sizes itself: every copy in srcset, so
// it loads what the `sizes` box needs at the screen's density.
export const responsiveImageFor = (image: SizedImage | null, fallbackCssPixels: number) => {
  if (!image) return null;
  const src = imageUrlFor(image, fallbackCssPixels);
  if (!src) return null;
  const srcSet = imageCandidates(image)
    .map(({ url, width }) => {
      const resolved = mediaUrlFor(url);
      return resolved ? `${resolved} ${width}w` : null;
    })
    .filter(Boolean)
    .join(", ");
  return {
    src,
    srcSet: srcSet || undefined,
    width: image.width ?? undefined,
    height: image.height ?? undefined,
  };
};

export const imageExtensionForMimeType = (mimeType: string) => {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  return "jpg";
};

export const imageMimeTypeForAsset = (asset: PickedImageAsset) => {
  const explicit = asset.mimeType?.trim().toLowerCase();
  if (explicit?.startsWith("image/")) return explicit;
  const name = (asset.fileName ?? "").toLowerCase();
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".webp")) return "image/webp";
  if (name.endsWith(".gif")) return "image/gif";
  return "image/jpeg";
};

const safeFileName = (
  rawName: string | null | undefined,
  fallbackBaseName: string,
  extension: string,
) => {
  const base = (rawName?.split(/[\\/]/).pop()?.trim() || `${fallbackBaseName}.${extension}`)
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 96);
  const withName = base || `${fallbackBaseName}.${extension}`;
  return /\.[a-zA-Z0-9]{2,5}$/.test(withName) ? withName : `${withName}.${extension}`;
};

export const imageFileNameForAsset = (
  asset: PickedImageAsset,
  fallbackBaseName: string,
  mimeType: string,
) => safeFileName(asset.fileName, fallbackBaseName, imageExtensionForMimeType(mimeType));

export const imageBlobForForm = async (
  asset: PickedImageAsset,
  fallbackBaseName: string,
) => {
  const file = fileFor(asset.uri);
  const mimeType = imageMimeTypeForAsset(asset);
  const blob =
    file.type.toLowerCase() === mimeType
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

export const validatePickedMediaAsset = (asset: PickedMediaAsset) =>
  validateMediaAsset(asset, asset.fileSize ?? pickedFiles.get(asset.uri)?.size ?? 0);

export const mediaBlobForForm = async (
  asset: PickedMediaAsset,
  fallbackBaseName: string,
) => {
  const file = fileFor(asset.uri);
  const validationError = validateMediaAsset(asset, asset.fileSize ?? file.size);
  const kind = mediaKindForAsset(asset);
  const mimeType = mediaMimeTypeForAsset(asset);
  if (validationError || !kind || !mimeType) {
    throw new Error(`Invalid media asset: ${validationError ?? "media_unsupported"}`);
  }
  const fileType = file.type.split(";", 1)[0]?.trim().toLowerCase();
  const blob =
    fileType === mimeType
      ? file
      : new Blob([await file.arrayBuffer()], { type: mimeType });
  return {
    blob,
    fileName: safeFileName(asset.fileName, fallbackBaseName, mediaExtensionForMimeType(mimeType)),
    kind,
    mimeType,
  };
};

// Paints a copy the browser already has (the small one a card showed) behind
// a photo that is still loading, so the open post shows the photo at once
// and sharpens it when the right copy arrives. A ref callback.
export const showWhileLoading = (url: string | null | undefined) => (img: HTMLImageElement | null) => {
  if (!img || !url) return;
  if (img.complete) return void img.style.removeProperty("background-image");
  img.style.backgroundImage = `url("${url}")`;
  const clear = () => img.style.removeProperty("background-image");
  img.addEventListener("load", clear, { once: true });
  return () => img.removeEventListener("load", clear);
};

// The photo's width over its height, for CSS that sizes the box before the
// photo loads (spotDetail.css).
export const photoRatioStyle = (image: { width?: number | null; height?: number | null } | null) =>
  image?.width && image.height ? ({ "--photo-ratio": image.width / image.height } as CSSProperties) : undefined;
