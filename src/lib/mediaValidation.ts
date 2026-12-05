export const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_VIDEO_DURATION_MS = 30_000;

export type MediaKind = "image" | "video";
export type MediaValidationError =
  | "image_too_large"
  | "media_unsupported"
  | "video_too_large"
  | "video_too_long";

export type MediaAssetMetadata = {
  duration?: number | null;
  fileSize?: number | null;
  mimeType?: string | null;
  type?: string | null;
  uri: string;
};

export type SpotMediaMetadata = {
  imageUrl?: string | null;
  mediaKind?: string | null;
  mediaMime?: string | null;
  mediaUrl?: string | null;
};

const fileExtension = (value: string) =>
  value.split(/[?#]/, 1)[0]?.split(".").pop()?.toLowerCase() ?? "";

const normalizedMime = (value?: string | null) =>
  value?.split(";", 1)[0]?.trim().toLowerCase() ?? "";

export const mediaKindForAsset = (
  asset: MediaAssetMetadata,
): MediaKind | null => {
  const mimeType = normalizedMime(asset.mimeType);
  const extension = fileExtension(asset.uri);
  if (
    asset.type === "video" ||
    mimeType.startsWith("video/") ||
    ["m4v", "mov", "mp4"].includes(extension)
  ) {
    return "video";
  }
  if (
    asset.type === "image" ||
    mimeType.startsWith("image/") ||
    ["jpeg", "jpg", "png", "webp"].includes(extension)
  ) {
    return "image";
  }
  return null;
};

export const mediaMimeTypeForAsset = (
  asset: MediaAssetMetadata,
): string | null => {
  const kind = mediaKindForAsset(asset);
  const mimeType = normalizedMime(asset.mimeType);
  const extension = fileExtension(asset.uri);
  if (kind === "image") {
    if (mimeType === "image/jpg") return "image/jpeg";
    if (["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
      return mimeType;
    }
    if (mimeType) return null;
    if (extension === "png") return "image/png";
    if (extension === "webp") return "image/webp";
    if (["jpeg", "jpg"].includes(extension) || asset.type === "image") {
      return "image/jpeg";
    }
  }
  if (kind === "video") {
    if (mimeType === "video/quicktime") return "video/quicktime";
    if (mimeType === "video/x-m4v") return "video/x-m4v";
    if (mimeType === "video/mp4") return "video/mp4";
    if (mimeType) return null;
    if (extension === "mov") return "video/quicktime";
    if (extension === "m4v") return "video/x-m4v";
    if (extension === "mp4") return "video/mp4";
  }
  return null;
};

export const validateMediaAsset = (
  asset: MediaAssetMetadata,
  measuredFileSize = asset.fileSize ?? 0,
): MediaValidationError | null => {
  const kind = mediaKindForAsset(asset);
  const mimeType = mediaMimeTypeForAsset(asset);
  if (!kind || !mimeType || !Number.isFinite(measuredFileSize) || measuredFileSize <= 0) {
    return "media_unsupported";
  }
  if (kind === "image") {
    return measuredFileSize > MAX_IMAGE_UPLOAD_BYTES ? "image_too_large" : null;
  }
  if (measuredFileSize > MAX_VIDEO_UPLOAD_BYTES) return "video_too_large";
  if (
    !Number.isFinite(asset.duration) ||
    !asset.duration ||
    asset.duration > MAX_VIDEO_DURATION_MS
  ) {
    return asset.duration && asset.duration > MAX_VIDEO_DURATION_MS
      ? "video_too_long"
      : "media_unsupported";
  }
  return null;
};

export const spotMediaFor = (spot: SpotMediaMetadata) => {
  const mediaUrl = spot.mediaUrl?.trim();
  if (mediaUrl) {
    const kind: MediaKind =
      spot.mediaKind === "video" || normalizedMime(spot.mediaMime).startsWith("video/")
        ? "video"
        : "image";
    return { kind, mimeType: normalizedMime(spot.mediaMime) || null, url: mediaUrl };
  }
  const legacyImageUrl = spot.imageUrl?.trim();
  return legacyImageUrl
    ? { kind: "image" as const, mimeType: "image/jpeg", url: legacyImageUrl }
    : null;
};
