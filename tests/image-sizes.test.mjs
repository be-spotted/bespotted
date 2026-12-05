import assert from "node:assert/strict";
import test from "node:test";

import {
  copyOrOriginal,
  imageCandidates,
  imageCopyFor,
  spotImage,
} from "../src/lib/imageSizes.ts";
import { withoutLapsedMedia } from "../src/lib/mediaUrl.ts";
import { pinPictureSource } from "../src/features/map/spotPinPicture.ts";

const landscape = {
  original: "/uploads/p.jpg",
  small: "/uploads/p.small.jpg",
  thumb: "/uploads/p.thumb.jpg",
  medium: "/uploads/p.medium.jpg",
  width: 2048,
  height: 1536,
};

test("the smallest copy that covers the drawn pixels is chosen", () => {
  assert.equal(imageCopyFor(landscape, 80), landscape.small);
  assert.equal(imageCopyFor(landscape, 224), landscape.thumb);
  assert.equal(imageCopyFor(landscape, 960), landscape.medium);
  assert.equal(imageCopyFor(landscape, 1600), landscape.medium, "only the photo viewer loads the original");
  assert.equal(imageCopyFor({ original: "/uploads/old.png" }, 80), "/uploads/old.png");
});

test("srcset widths follow the stored size and stop at the medium copy", () => {
  assert.deepEqual(imageCandidates(landscape), [
    { url: landscape.thumb, width: 320 },
    { url: landscape.medium, width: 1080 },
  ]);
  assert.deepEqual(imageCandidates({ ...landscape, width: 1536, height: 2048 }), [
    { url: landscape.thumb, width: 240 },
    { url: landscape.medium, width: 1080 },
  ]);
  assert.deepEqual(imageCandidates({ ...landscape, width: 300, height: 200 }), [
    { url: landscape.thumb, width: 300 },
  ]);
  assert.deepEqual(
    imageCandidates({ original: landscape.original, thumb: landscape.thumb }).map((c) => c.url),
    [landscape.thumb, landscape.original],
    "an older backend without a medium copy still offers the original",
  );
});

test("an older backend without copies keeps the originals", () => {
  assert.equal(copyOrOriginal("/uploads/a.jpg", null), "/uploads/a.jpg");
  assert.equal(copyOrOriginal("/uploads/a.jpg", "/uploads/a.small.jpg"), "/uploads/a.small.jpg");
  assert.equal(copyOrOriginal(null, "/uploads/a.small.jpg"), null);
  assert.equal(spotImage({ imageUrl: " " }), null);
  assert.equal(spotImage({ imageUrl: "/uploads/a.jpg" }).thumb, null);
});

test("lapsed copy links are dropped from a cached list like the originals", () => {
  const spot = {
    id: "a",
    imageUrl: "/uploads/a.jpg?expires=500&signature=x",
    imageThumbUrl: "/uploads/a.thumb.jpg?expires=500&signature=x",
    authorAvatarSmallUrl: "/uploads/b.small.jpg?expires=5000&signature=x",
  };
  const [kept] = withoutLapsedMedia([spot], 1_000);
  assert.equal(kept.imageUrl, null);
  assert.equal(kept.imageThumbUrl, null);
  assert.equal(kept.authorAvatarSmallUrl, spot.authorAvatarSmallUrl);
});

test("a pin shows the small copy, the same URL the points route sends", () => {
  const spot = {
    imageUrl: "/uploads/a.jpg",
    imageSmallUrl: "/uploads/a.small.jpg",
    authorAvatar: "/uploads/b.jpg",
    authorAvatarSmallUrl: "/uploads/b.small.jpg",
  };
  assert.equal(pinPictureSource(spot, "letter"), "/uploads/a.small.jpg");
  assert.equal(pinPictureSource({ ...spot, imageUrl: null, imageSmallUrl: null }, "letter"), "/uploads/b.small.jpg");
  assert.equal(pinPictureSource({ imageUrl: "/uploads/a.jpg" }, "letter"), "/uploads/a.jpg");
});
