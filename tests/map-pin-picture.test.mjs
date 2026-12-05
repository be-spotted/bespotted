import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { BoundedCache, coverSquare, pinPictureSource } = await import(
  "../src/features/map/spotPinPicture.ts"
);

const photo = "/uploads/photo.jpg?expires=1&signature=a";
const avatar = "https://img.clerk.com/avatar";

test("a pin shows the post's photo first, then the author's picture, then the letter", () => {
  assert.equal(pinPictureSource({ imageUrl: photo, authorAvatar: avatar }, "initial"), photo);
  assert.equal(pinPictureSource({ imageUrl: null, authorAvatar: avatar }, "initial"), avatar);
  assert.equal(pinPictureSource({ imageUrl: "  ", authorAvatar: " " }, "initial"), null);
  assert.equal(pinPictureSource({}, "initial"), null);
});

test("a video shows its poster, and media without a poster falls through", () => {
  const video = { mediaKind: "video", mediaUrl: "/uploads/media/clip.mp4", authorAvatar: avatar };
  assert.equal(pinPictureSource({ ...video, imageUrl: "/uploads/media/clip-thumbnail.jpg" }, "initial"),
    "/uploads/media/clip-thumbnail.jpg");
  assert.equal(pinPictureSource(video, "initial"), avatar);
  assert.equal(pinPictureSource({ mediaKind: "image", mediaUrl: photo }, "initial"), photo);
});

test("an anonymous post shows its photo but never its author's picture", () => {
  assert.equal(pinPictureSource({ isAnonymous: true, imageUrl: photo, authorAvatar: avatar }, "anonymous"), photo);
  assert.equal(pinPictureSource({ isAnonymous: true, authorAvatar: avatar }, "anonymous"), null);
  assert.equal(pinPictureSource({ isAnonymous: true, authorAvatar: avatar }, "initial"), null);
  assert.equal(pinPictureSource({ authorAvatar: avatar }, "anonymous"), null);
});

test("a meetup keeps its hour on the pin", () => {
  assert.equal(pinPictureSource({ isMeetup: true, imageUrl: photo, authorAvatar: avatar }, "time"), null);
});

test("the picture is cropped to its middle square", () => {
  assert.deepEqual(coverSquare(2048, 1536), { x: 256, y: 0, size: 1536 });
  assert.deepEqual(coverSquare(1080, 1920), { x: 0, y: 420, size: 1080 });
  assert.deepEqual(coverSquare(64, 64), { x: 0, y: 0, size: 64 });
});

test("the picture cache drops the least recently used picture", () => {
  const cache = new BoundedCache(2);
  cache.set("a", 1);
  cache.set("b", 2);
  assert.equal(cache.get("a"), 1);
  cache.set("c", 3);
  assert.equal(cache.get("b"), undefined);
  assert.equal(cache.get("a"), 1);
  assert.equal(cache.get("c"), 3);
  assert.equal(cache.size, 2);
});
