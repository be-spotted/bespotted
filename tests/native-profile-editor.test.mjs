import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const { PROFILE_IMAGE_ASPECT, profileImageProblem, profileImageSourceButtons } = await import(
  "../src/features/map/profile/profileImageSource.ts"
);
const { CROP_ASPECT } = await import("../src/features/profile/cropMath.ts");

test("the editor is the web's, from src/ui, without Paper", () => {
  const editor = read("src/features/profile/EditProfileSheet.tsx");
  assert.doesNotMatch(editor, /react-native-paper|<Modal/);
  assert.match(editor, /LIMITS = \{ name: 64, handle: 20, status: 80, bio: 240 \}/);
  assert.match(editor, /value\.replace\(\/\^@\+\/, ""\)\.toLowerCase\(\)/);
  assert.match(editor, /disabled=\{savingProfile \|\| !ctx\.profileDisplayName\.trim\(\)\}/);
  assert.match(editor, /<ProfileCover uri=\{coverUrl\} height=\{EDIT_COVER_HEIGHT\}/);
});

test("pictures are framed to the profile's aspect on the picker's crop screen", () => {
  assert.deepEqual(PROFILE_IMAGE_ASPECT.avatar, [CROP_ASPECT.avatar, 1]);
  assert.deepEqual(PROFILE_IMAGE_ASPECT.cover, [CROP_ASPECT.cover, 1]);
  const picker = read("src/features/map/profile/pickProfileImageNative.ts");
  assert.match(picker, /allowsEditing: true/);
  assert.match(picker, /requestCameraPermissionsAsync/);
  assert.match(picker, /validatePickedMediaAsset\(asset\)/);
});

test("a picture comes from the gallery or the camera, or nothing on cancel", () => {
  const picked = [];
  const { title, buttons } = profileImageSourceButtons("cover", "pl", (source) => picked.push(source));
  assert.equal(title, "Zmień tło");
  assert.deepEqual(buttons.map((button) => button.text), ["Dodaj zdjęcie", "Zrób zdjęcie", "Anuluj"]);
  assert.equal(buttons[2].style, "cancel");
  for (const button of buttons) button.onPress();
  assert.deepEqual(picked, ["library", "camera", null]);
});

test("a refused file says why, in the web's words", () => {
  assert.match(profileImageProblem("image_too_large", "pl"), /10 MB/);
  assert.match(profileImageProblem("media_unsupported", "en"), /supported photo/);
});
