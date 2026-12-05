import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { ApiRequestError } = await import("../src/lib/api/ApiRequestError.ts");
const { publishFailure, spotCreatedProperties } =
  await import("../src/features/map/composer/publishLogic.ts");
const { feedHeaderText, selectedAuthorText } =
  await import("../src/features/map/feed/feedHeader.ts");

const copy = {
  publishFailed: "failed",
  publishPaused: "paused",
  mediaUnsupported: "media",
  mediaRejected: "rejected",
};
const apiError = (code, field = null) =>
  new ApiRequestError({ message: "server says", status: 400, code, field });

test("publishFailure maps moderation and kill switch codes", () => {
  assert.equal(
    publishFailure(apiError("moderation_unavailable"), copy, "pl").submissionState,
    "unavailable",
  );
  assert.equal(
    publishFailure(apiError("moderation_blocked"), copy, "pl").submissionState,
    "blocked",
  );
  const paused = publishFailure(apiError("feature_disabled"), copy, "pl");
  assert.equal(paused.submissionState, "failed");
  assert.equal(paused.composerError.message, "paused");
});

test("publishFailure explains a rejected photo or video and keeps the caption editable", () => {
  const failure = publishFailure(apiError("moderation_blocked", "media"), copy, "pl");
  assert.equal(failure.submissionState, "blocked");
  assert.equal(failure.touchCaption, false);
  assert.equal(failure.composerError.field, "media");
  assert.equal(failure.composerError.message, "rejected");
  assert.equal(failure.composerError.retryable, false);
});

test("publishFailure keeps server text and touches the caption field", () => {
  const failure = publishFailure(apiError("validation_error", "caption"), copy, "pl");
  assert.equal(failure.touchCaption, true);
  assert.equal(failure.composerError.field, "caption");
  assert.equal(failure.composerError.message, "server says");
});

test("publishFailure handles non-API errors", () => {
  assert.equal(
    publishFailure(new Error("Invalid media asset: x"), copy, "pl").composerError
      .message,
    "media",
  );
  assert.equal(
    publishFailure(new TypeError("Network request failed"), copy, "pl").composerError
      .message,
    "failed",
  );
  const unknown = publishFailure("nope", copy, "pl");
  assert.deepEqual(unknown, {
    submissionState: "failed",
    touchCaption: false,
    composerError: {
      code: "request_failed",
      field: null,
      message: "failed",
      retryable: true,
    },
  });
});

test("spotCreatedProperties counts topics and rounds media size", () => {
  const properties = spotCreatedProperties({
    localOnly: false,
    mediaAsset: { fileSize: 250 * 1024, duration: 1500 },
    mediaKind: "video",
    published: { caption: "abc", topics: "a,b", isMeetup: true },
    spotTtlHours: 24,
    spotVisibility: "public",
  });
  assert.equal(properties.caption_length, 3);
  assert.equal(properties.topic_count, 2);
  assert.equal(properties.has_image, false);
  assert.equal(properties.has_media, true);
  assert.equal(properties.media_kilobytes, 300);
  assert.equal(properties.media_duration_seconds, 2);
  assert.equal(properties.visibility, "public");
  const empty = spotCreatedProperties({
    localOnly: true,
    published: { caption: "", topics: "" },
    spotTtlHours: 1,
    spotVisibility: "public",
  });
  assert.equal(empty.media_kind, "none");
  assert.equal(empty.topic_count, 0);
});

test("feed header follows the following feed or the active hub, and names the map area", () => {
  const base = {
    activeHub: { title: "Okolica", subtitle: "Wpisy" },
    areaTitle: "Ten obszar",
    followingFeed: "Obserwowani",
    followingFeedSubtitle: "Od osób",
    inArea: false,
  };
  assert.deepEqual(feedHeaderText({ ...base, feedFollowingOnly: false }), {
    feedHeaderTitle: "Okolica",
    feedHeaderSubtitle: "Wpisy",
  });
  assert.deepEqual(feedHeaderText({ ...base, feedFollowingOnly: true }), {
    feedHeaderTitle: "Obserwowani",
    feedHeaderSubtitle: "Od osób",
  });
  assert.equal(feedHeaderText({ ...base, feedFollowingOnly: false, inArea: true }).feedHeaderSubtitle, "Ten obszar");
});

test("selected author prefers the backend handle and trims the avatar", () => {
  assert.deepEqual(selectedAuthorText(null), {
    selectedAuthorHandle: "",
    selectedAvatarUrl: null,
  });
  assert.deepEqual(
    selectedAuthorText({
      authorId: "u",
      authorName: "A",
      authorHandle: "ania",
      authorAvatar: " x ",
    }),
    { selectedAuthorHandle: "@ania", selectedAvatarUrl: "x" },
  );
  assert.equal(
    selectedAuthorText({ authorId: "u", authorName: "A", authorAvatar: "  " })
      .selectedAvatarUrl,
    null,
  );
});
