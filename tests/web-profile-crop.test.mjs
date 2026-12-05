import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  CROP_ASPECT,
  CROP_OUTPUT,
  INITIAL_CROP_VIEW,
  MAX_CROP_ZOOM,
  clampView,
  outputSize,
  panView,
  rescaleView,
  sourceRect,
  zoomViewAt,
} from "../src/features/profile/cropMath.ts";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);
const closeRect = (actual, expected) =>
  ["x", "y", "width", "height"].forEach((key) => close(actual[key], expected[key]));

const landscape = { width: 4000, height: 3000 };
const coverFrame = { width: 480, height: 160 };
const avatarFrame = { width: 300, height: 300 };

test("crop frames use the profile aspects and output sizes", () => {
  assert.equal(CROP_ASPECT.avatar, 1);
  assert.equal(CROP_ASPECT.cover, 3);
  assert.deepEqual(CROP_OUTPUT.avatar, { width: 512, height: 512 });
  assert.equal(CROP_OUTPUT.cover.width / CROP_OUTPUT.cover.height, CROP_ASPECT.cover);
  assert.match(source("webapp/src/styles/profile.css"), /\.profile-cover,\n\.edit-cover \{[^}]*aspect-ratio: 3 \/ 1;/);
});

test("the starting crop is the centred largest rectangle of the frame aspect", () => {
  closeRect(sourceRect(INITIAL_CROP_VIEW, landscape, avatarFrame), {
    x: 500,
    y: 0,
    width: 3000,
    height: 3000,
  });
  closeRect(sourceRect(INITIAL_CROP_VIEW, landscape, coverFrame), {
    x: 0,
    y: 833.3333333333334,
    width: 4000,
    height: 1333.3333333333333,
  });
});

test("panning moves the crop the other way and stops at the image edge", () => {
  const moved = panView(INITIAL_CROP_VIEW, { x: 30, y: 0 }, landscape, avatarFrame);
  const scale = 300 / 3000;
  closeRect(sourceRect(moved, landscape, avatarFrame), {
    x: 500 - 30 / scale,
    y: 0,
    width: 3000,
    height: 3000,
  });
  const far = panView(INITIAL_CROP_VIEW, { x: 10_000, y: 10_000 }, landscape, avatarFrame);
  assert.deepEqual(far.offset, { x: 50, y: 0 });
  closeRect(sourceRect(far, landscape, avatarFrame), { x: 0, y: 0, width: 3000, height: 3000 });
});

test("zoom is clamped and keeps the point under the cursor in place", () => {
  assert.equal(clampView({ zoom: 99, offset: { x: 0, y: 0 } }, landscape, avatarFrame).zoom, MAX_CROP_ZOOM);
  assert.equal(clampView({ zoom: 0.2, offset: { x: 0, y: 0 } }, landscape, avatarFrame).zoom, 1);
  assert.equal(clampView({ zoom: Number.NaN, offset: { x: 0, y: 0 } }, landscape, avatarFrame).zoom, 1);

  const anchor = { x: 60, y: -40 };
  const before = sourceRect(INITIAL_CROP_VIEW, landscape, avatarFrame);
  const zoomed = zoomViewAt(INITIAL_CROP_VIEW, 2, anchor, landscape, avatarFrame);
  const after = sourceRect(zoomed, landscape, avatarFrame);
  assert.equal(zoomed.zoom, 2);
  close(after.width, 1500);
  const pointUnder = (rect, frame) => ({
    x: rect.x + ((anchor.x + frame.width / 2) / frame.width) * rect.width,
    y: rect.y + ((anchor.y + frame.height / 2) / frame.height) * rect.height,
  });
  const a = pointUnder(before, avatarFrame);
  const b = pointUnder(after, avatarFrame);
  close(a.x, b.x);
  close(a.y, b.y);
});

test("the crop survives the frame being laid out at another size", () => {
  const view = zoomViewAt(INITIAL_CROP_VIEW, 2.5, { x: 40, y: 20 }, landscape, coverFrame);
  const wider = { width: 960, height: 320 };
  closeRect(
    sourceRect(rescaleView(view, coverFrame, wider), landscape, wider),
    sourceRect(view, landscape, coverFrame),
  );
});

test("the output keeps the frame aspect and never upscales a small photo", () => {
  const big = sourceRect(INITIAL_CROP_VIEW, landscape, coverFrame);
  assert.deepEqual(outputSize(big, CROP_OUTPUT.cover), { width: 1500, height: 500 });
  const small = sourceRect(INITIAL_CROP_VIEW, { width: 300, height: 400 }, avatarFrame);
  assert.deepEqual(outputSize(small, CROP_OUTPUT.avatar), { width: 300, height: 300 });
});

test("each picture changes where it is: a camera button on the cover and on the picture", () => {
  const css = source("webapp/src/styles/profile.css");
  assert.match(css, /\.edit-avatar-block \{[^}]*margin-top: -42px;[^}]*position: relative;/);
  const editor = source("webapp/src/features/profile/EditProfileSheet.tsx");
  const cover = editor.slice(editor.indexOf('className="edit-cover"'), editor.indexOf('className="edit-avatar-block"'));
  assert.match(cover, /chooseProfileCover\(\)/);
  const avatar = editor.slice(editor.indexOf('className="profile-avatar-ring large edit-avatar"'));
  assert.match(avatar.slice(0, avatar.indexOf("</span>")), /chooseProfileAvatar\(\)/);
  assert.doesNotMatch(css, /\.edit-cover-action/);
});
