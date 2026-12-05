import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { composerPictureRow, movePicture, pictureRoom, picturesFull, planPictureAdd, removePicture } =
  await import("../src/features/spots/composerPictures.ts");

const picture = (name) => ({ uri: `file:///${name}.jpg`, type: "image", mimeType: "image/jpeg" });
const video = (name) => ({ uri: `file:///${name}.mp4`, type: "video", mimeType: "video/mp4" });

test("the first picture is the media and the rest follow, a video stands alone", () => {
  const [a, b] = [picture("a"), picture("b")];
  assert.deepEqual(composerPictureRow(a, [b]), { video: null, pictures: [a, b] });
  const clip = video("c");
  assert.deepEqual(composerPictureRow(clip, []), { video: clip, pictures: [] });
  assert.deepEqual(composerPictureRow(null, []), { video: null, pictures: [] });
});

test("adding keeps to the limit and frees what does not fit", () => {
  const [a, b, c] = [picture("a"), picture("b"), picture("c")];
  assert.deepEqual(planPictureAdd([b, c], [a], 2), { kind: "pictures", next: [a, b], released: [c], tooMany: true });
  assert.deepEqual(planPictureAdd([b], [a], 3), { kind: "pictures", next: [a, b], released: [], tooMany: false });
  assert.deepEqual(planPictureAdd([b], [a], 1), { kind: "pictures", next: null, released: [b], tooMany: true });
  assert.equal(planPictureAdd([], [a], 3), null);
});

test("a video is taken only alone, otherwise every picked file is freed", () => {
  const clip = video("v");
  assert.deepEqual(planPictureAdd([clip], [], 3), { kind: "video", asset: clip });
  const a = picture("a");
  assert.deepEqual(planPictureAdd([clip], [a], 3), { kind: "videoAlone", released: [clip] });
  assert.deepEqual(planPictureAdd([clip, a], [], 3), { kind: "videoAlone", released: [clip, a] });
});

test("room, full, move and remove", () => {
  assert.equal(pictureRoom(1, 1), 1);
  assert.equal(pictureRoom(4, 1), 3);
  assert.equal(picturesFull(1, 1), false);
  assert.equal(picturesFull(3, 3), true);
  const [a, b, c] = [picture("a"), picture("b"), picture("c")];
  assert.deepEqual(movePicture([a, b, c], 0, 1), [b, a, c]);
  assert.equal(movePicture([a, b], 0, -1), null);
  assert.equal(movePicture([a, b], 1, 1), null);
  assert.deepEqual(removePicture([a, b, c], 1), [a, c]);
});
