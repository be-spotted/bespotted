import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the app picks several pictures or one video, or takes a photo, as the web does", () => {
  const picker = source("src/features/spots/mediaPicker.ts");
  assert.match(picker, /allowsMultipleSelection: several/);
  assert.match(picker, /selectionLimit: several \? room : 1/);
  assert.match(picker, /orderedSelection: true/);
  assert.match(picker, /picturesOnly \? \["images"\] : \["images", "videos"\]/);
  assert.match(picker, /requestCameraPermissionsAsync\(\)/);
  assert.match(picker, /error: "permission_denied"/);
  // Cropping cannot pick several files, so the old crop presets are gone.
  assert.doesNotMatch(picker, /allowsEditing|cropAspect/);
  assert.match(picker, /spotPictureLimitLoader\(API_URL\)/);
});

test("both clients share one pictures hook and only inject how files are picked", () => {
  const shared = source("src/features/spots/useComposerPictures.ts");
  assert.match(shared, /return await c\.platform\.pick\(room, options\);/);
  assert.match(shared, /pickWhilePreparing\(room, \{ picturesOnly/);
  assert.match(shared, /pickWhilePreparing\(1, \{ camera: true \}\)/);
  assert.doesNotMatch(shared, /from "react-native"|window\.|document\./);
  const web = source("webapp/src/features/spots/useComposerPictures.ts");
  assert.match(web, /pick: pickSpotPictures/);
  assert.match(web, /release: releasePickedFile/);
});
