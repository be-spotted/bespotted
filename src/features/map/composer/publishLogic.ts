import type { AppLanguage, Spot, SpotVisibility } from "../../../app/types";
import {
  ApiRequestError,
  isMediaRejection,
  userErrorMessage,
} from "../../../lib/api/ApiRequestError";
import type { SpotComposerError } from "../../spots/useSpotDraft";

export const PUBLISH_ATTEMPT_COOLDOWN_MS = 1200;

export type PublishFailure = {
  composerError: SpotComposerError;
  submissionState: "unavailable" | "blocked" | "failed";
  touchCaption: boolean;
};

export function publishFailure(
  error: unknown,
  copy: {
    publishFailed: string;
    publishPaused: string;
    mediaUnsupported: string;
    mediaRejected: string;
  },
  language: AppLanguage,
): PublishFailure {
  if (error instanceof ApiRequestError) {
    const unavailable = error.code === "moderation_unavailable";
    const blocked = error.code === "moderation_blocked";
    const featureDisabled = error.code === "feature_disabled";
    return {
      submissionState: unavailable
        ? "unavailable"
        : blocked
          ? "blocked"
          : "failed",
      touchCaption: error.field === "caption",
      composerError: {
        code: error.code ?? "request_failed",
        field: (error.field ?? null) as SpotComposerError["field"],
        message: featureDisabled
          ? copy.publishPaused
          : isMediaRejection(error)
            ? copy.mediaRejected
            : userErrorMessage(error, copy.publishFailed, language),
        retryable: error.retryable,
        mediaIndex: error.mediaIndex,
      },
    };
  }
  const message =
    error instanceof Error && error.message.startsWith("Invalid media asset:")
      ? copy.mediaUnsupported
      : copy.publishFailed;
  return {
    submissionState: "failed",
    touchCaption: false,
    composerError: {
      code: "request_failed",
      field: null,
      message,
      retryable: true,
    },
  };
}

export function spotCreatedProperties({
  mediaAsset,
  mediaKind,
  published,
  localOnly,
  spotTtlHours,
  spotVisibility,
}: {
  localOnly: boolean;
  mediaAsset:
    { fileSize?: number | null; duration?: number | null } | null | undefined;
  mediaKind: string | null | undefined;
  published: Spot;
  spotTtlHours: number;
  spotVisibility: SpotVisibility;
}) {
  return {
    local_only: localOnly,
    caption_length: published.caption.length,
    topic_count: published.topics ? published.topics.split(",").length : 0,
    has_image: mediaKind === "image",
    has_media: !!mediaKind,
    media_kind: mediaKind ?? "none",
    media_kilobytes: mediaAsset?.fileSize
      ? Math.round(mediaAsset.fileSize / (100 * 1024)) * 100
      : 0,
    media_duration_seconds: Math.round((mediaAsset?.duration ?? 0) / 1000),
    is_meetup: !!published.isMeetup,
    is_anonymous: !!published.isAnonymous,
    ttl_hours: spotTtlHours,
    visibility: published.visibility ?? spotVisibility,
  };
}
