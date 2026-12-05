import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { ApiRequestError } = await import("../src/lib/api/ApiRequestError.ts");
const { spotPictureCount, spotPictures } = await import("../src/lib/imageSizes.ts");
const { withoutLapsedMedia } = await import("../src/lib/mediaUrl.ts");

const signed = (path, expires = 2_000_000_000) => `${path}?expires=${expires}&signature=s`;
const picture = (name, expires) => ({
  url: signed(`/uploads/${name}.jpg`, expires),
  smallUrl: signed(`/uploads/${name}.small.jpg`, expires),
  thumbUrl: signed(`/uploads/${name}.thumb.jpg`, expires),
  mediumUrl: signed(`/uploads/${name}.medium.jpg`, expires),
  width: 1200,
  height: 900,
});

test("a post lists its pictures in order, the first being its own image", () => {
  const spot = {
    mediaKind: "image",
    imageUrl: signed("/uploads/a.jpg"),
    pictures: [picture("a"), picture("b"), picture("c")],
  };
  assert.deepEqual(
    spotPictures(spot).map((image) => image.original),
    spot.pictures.map((each) => each.url),
  );
  assert.equal(spotPictures(spot)[1].medium, spot.pictures[1].mediumUrl);
  assert.equal(spotPictureCount(spot), 3);
});

test("an older backend's photo post is one picture and a video none", () => {
  const photo = { mediaKind: "image", imageUrl: "/uploads/a.jpg", imageMediumUrl: "/uploads/a.medium.jpg" };
  assert.deepEqual(spotPictures(photo).map((image) => image.medium), ["/uploads/a.medium.jpg"]);
  assert.equal(spotPictureCount(photo), 1);
  const video = { mediaKind: "video", imageUrl: "/uploads/poster.jpg", pictures: [] };
  assert.deepEqual(spotPictures(video), []);
  assert.equal(spotPictureCount(video), 0);
  assert.equal(spotPictureCount({ mediaKind: "video", imageUrl: "/uploads/poster.jpg" }), 0);
});

test("pictures lapse with the post's image in a cached list", () => {
  const spot = {
    mediaKind: "image",
    imageUrl: signed("/uploads/a.jpg", 100),
    pictures: [picture("a", 100), picture("b", 100)],
  };
  const [fresh] = withoutLapsedMedia([spot], 200);
  assert.equal(fresh.imageUrl, null);
  assert.deepEqual(fresh.pictures, []);
  const [kept] = withoutLapsedMedia([spot], 50);
  assert.equal(kept.pictures.length, 2);
});

test("an error about one picture names its position", async () => {
  const response = new Response(
    JSON.stringify({ error: "x", code: "moderation_blocked", field: "media", retryable: false, mediaIndex: 2 }),
    { status: 422 },
  );
  const error = await ApiRequestError.fromResponse(response);
  assert.equal(error.mediaIndex, 2);
  const plain = await ApiRequestError.fromResponse(new Response(JSON.stringify({ error: "x" }), { status: 400 }));
  assert.equal(plain.mediaIndex, null);
});

test("the viewer gets every picture's copies, from the largest, for an original that does not load", async () => {
  const { smallerCopies } = await import("../src/lib/imageSizes.ts");
  const [, second] = spotPictures({ mediaKind: "image", imageUrl: signed("/uploads/a.jpg", 900), pictures: [picture("a", 900), picture("b", 900)] });
  assert.deepEqual(smallerCopies(second).map((copy) => copy.match(/b\.(\w+)\.jpg/)[1]), ["medium", "thumb", "small"]);
  assert.deepEqual(smallerCopies({ original: "/uploads/c.jpg", medium: "/uploads/c.jpg", small: null }), [], "an older backend's copy that is the original is no fallback");
  const viewer = readFileSync(new URL("../src/features/spots/postViewerPhoto.ts", import.meta.url), "utf8");
  assert.match(viewer, /copies: smallerCopies\(picture\)\.flatMap\(\(copy\) => mediaUrlFor\(copy\) \?\? \[\]\)/);
});

test("the viewer stores a signed picture by its path and falls back through the copies", async () => {
  const viewer = readFileSync(new URL("../src/ui/overlays/PhotoViewer.tsx", import.meta.url), "utf8");
  assert.match(viewer, /uris=\{\[source, \.\.\.\(photo\.copies\?\.\[page\] \?\? \[\]\)\]\}/);
  assert.match(viewer, /source=\{signed \? cachedMediaSource\(uri\) : \{ uri \}\}/);
  assert.match(viewer, /onError=\{\(\) => setAttempt\(\(current\) => current \+ 1\)\}/);
});
