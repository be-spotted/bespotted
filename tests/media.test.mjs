import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  MAX_IMAGE_UPLOAD_BYTES,
  MAX_VIDEO_DURATION_MS,
  MAX_VIDEO_UPLOAD_BYTES,
  mediaKindForAsset,
  mediaMimeTypeForAsset,
  spotMediaFor,
  validateMediaAsset,
} from "../src/lib/mediaValidation.ts";

test("accepted image metadata respects the 10 MiB limit", () => {
  const image = {
    fileSize: MAX_IMAGE_UPLOAD_BYTES,
    mimeType: "image/jpeg",
    type: "image",
    uri: "file:///photo.jpg",
  };
  assert.equal(mediaKindForAsset(image), "image");
  assert.equal(mediaMimeTypeForAsset(image), "image/jpeg");
  assert.equal(validateMediaAsset(image), null);
  assert.equal(
    validateMediaAsset({ ...image, fileSize: MAX_IMAGE_UPLOAD_BYTES + 1 }),
    "image_too_large",
  );
});

test("accepted MP4 metadata respects duration and size limits", () => {
  const video = {
    duration: MAX_VIDEO_DURATION_MS,
    fileSize: MAX_VIDEO_UPLOAD_BYTES,
    mimeType: "video/mp4",
    type: "video",
    uri: "file:///clip.mp4",
  };
  assert.equal(mediaKindForAsset(video), "video");
  assert.equal(mediaMimeTypeForAsset(video), "video/mp4");
  assert.equal(validateMediaAsset(video), null);
  assert.equal(
    validateMediaAsset({ ...video, duration: MAX_VIDEO_DURATION_MS + 1 }),
    "video_too_long",
  );
  assert.equal(
    validateMediaAsset({ ...video, fileSize: MAX_VIDEO_UPLOAD_BYTES + 1 }),
    "video_too_large",
  );
});

test("unsupported or incomplete media metadata is rejected", () => {
  assert.equal(
    validateMediaAsset({
      fileSize: 100,
      mimeType: "image/heic",
      type: "image",
      uri: "file:///photo.heic",
    }),
    "media_unsupported",
  );
  assert.equal(
    validateMediaAsset({
      duration: null,
      fileSize: 100,
      mimeType: "video/mp4",
      type: "video",
      uri: "file:///clip.mp4",
    }),
    "media_unsupported",
  );
});

test("spot media prefers the new contract and keeps legacy images", () => {
  assert.deepEqual(
    spotMediaFor({
      imageUrl: "/uploads/thumbnail.jpg",
      mediaKind: "video",
      mediaMime: "video/mp4",
      mediaUrl: "/uploads/clip.mp4",
    }),
    { kind: "video", mimeType: "video/mp4", url: "/uploads/clip.mp4" },
  );
  assert.deepEqual(spotMediaFor({ imageUrl: "/uploads/legacy.jpg" }), {
    kind: "image",
    mimeType: "image/jpeg",
    url: "/uploads/legacy.jpg",
  });
});

test("web frees a picked file once the composer or profile no longer uses it", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const media = read("webapp/src/lib/media.ts");
  const release = media.slice(media.indexOf("export const releasePickedFile"));
  assert.match(release, /URL\.revokeObjectURL\(uri\);\s+pickedFiles\.delete\(uri\);/);
  // Every picked picture the composer stops holding is freed, also one that
  // moved from first place to another (useComposerPictures).
  const pictures = read("src/features/spots/useComposerPictures.ts");
  assert.match(pictures, /const dropped = droppedPictureUris\(heldUris\.current, uris\);/);
  const row = read("src/features/spots/composerPictures.ts");
  assert.match(row, /held\.filter\(\(uri\) => !current\.includes\(uri\)\)/);
  assert.match(pictures, /if \(!c\.demo\) dropped\.forEach\(c\.platform\.release\);/);
  assert.match(read("webapp/src/features/spots/useComposerPictures.ts"), /release: releasePickedFile/);
  // A refused or left-over file from the picker is freed at once.
  const picker = read("webapp/src/lib/mediaPicker.ts");
  assert.match(picker, /error \?\?= problem;\s+releasePickedFile\(asset\.uri\);/);
  const profile = read("webapp/src/features/map/controller/useProfileController.ts");
  assert.match(profile, /releasePickedFile\(/);
});
