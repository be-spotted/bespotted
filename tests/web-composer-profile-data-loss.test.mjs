import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// A computed path keeps this browser module out of the React Native type check.
const shrinkModule = new URL("../webapp/src/lib/pictureShrink.ts", import.meta.url).href;
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const fakeCanvas = (context) => {
  const canvas = {
    width: 0,
    height: 0,
    sizesAtEncode: null,
    getContext: () => context,
    toBlob: (resolve) => {
      canvas.sizesAtEncode = [canvas.width, canvas.height];
      resolve(new Blob([new Uint8Array(10)], { type: "image/jpeg" }));
    },
  };
  return canvas;
};

const withCanvas = async (context, run) => {
  const canvas = fakeCanvas(context);
  globalThis.document = { createElement: () => canvas };
  globalThis.createImageBitmap = async () => ({ width: 8000, height: 6000, close: () => undefined });
  try {
    return await run(canvas);
  } finally {
    delete globalThis.document;
    delete globalThis.createImageBitmap;
  }
};

const bigPhoto = () => new File([new Uint8Array(4 * 1024 * 1024)], "IMG_1.jpg", { type: "image/jpeg" });

test("a photo the browser cannot draw is sent as it is, not as a black picture", async () => {
  const { shrinkPicture } = await import(shrinkModule);
  const file = bigPhoto();
  await withCanvas(null, async (canvas) => {
    assert.equal(await shrinkPicture(file), file);
    assert.equal(canvas.sizesAtEncode, null);
  });
});

test("a shrunk photo frees its canvas after encoding", async () => {
  const { shrinkPicture } = await import(shrinkModule);
  let drawn = 0;
  await withCanvas({ drawImage: () => (drawn += 1) }, async (canvas) => {
    const result = await shrinkPicture(bigPhoto());
    assert.equal(drawn, 1);
    assert.equal(result.name, "IMG_1.jpg");
    assert.equal(result.type, "image/jpeg");
    assert.deepEqual(canvas.sizesAtEncode, [2048, 1536]);
    assert.deepEqual([canvas.width, canvas.height], [0, 0]);
  });
});

test("a new or removed profile picture keeps the text being edited", () => {
  const state = source("src/features/map/profile/useProfileState.ts");
  const images = state.slice(state.indexOf("const setProfileImagesFromData"), state.indexOf("const setProfileDraftFromData"));
  assert.doesNotMatch(images, /setProfileDisplayName|setProfileHandle|setProfileStatus|setProfileBio/);
  const actions = source("src/features/map/profile/useProfileActions.ts");
  for (const name of ["removeProfileAvatar", "chooseProfileImage"]) {
    const body = actions.slice(actions.indexOf(`const ${name}`));
    const end = body.indexOf("\n  };\n");
    assert.match(body.slice(0, end), /setProfileImagesFromData\(profile\)/, name);
    assert.doesNotMatch(body.slice(0, end), /setProfileDraftFromData/, name);
  }
});

test("a post being sent cannot be discarded or edited", () => {
  const flow = source("src/features/map/composer/useComposerFlow.ts");
  assert.match(flow, /const requestDiscardComposer = useCallback\(\(\) => \{\n    if \(saving\) return;/);
  const sheet = source("webapp/src/features/spots/ComposerSheet.tsx");
  assert.match(sheet, /kind: "close", language: ctx\.language, disabled: ctx\.saving/);
  assert.match(sheet, /disabled=\{ctx\.saving\}\n\s+error=\{captionError\}/);
  const row = source("webapp/src/features/spots/ComposerMediaRow.tsx");
  assert.match(row, /const locked = ctx\.saving;/);
  assert.match(row, /composer-picture-remove" disabled=\{locked\}/);
  assert.match(row, /disabled=\{locked \|\| index === 0\}/);
  assert.match(row, /disabled=\{locked \|\| index === count - 1\}/);
  assert.match(row, /composer-media-remove" disabled=\{locked\}/);
});

test("publishing waits for picked photos to be prepared", () => {
  const picker = source("webapp/src/lib/mediaPicker.ts");
  assert.match(picker, /if \(files\.length\) setPreparing\(1\);\n  try \{/);
  assert.match(picker, /\} finally \{\n    if \(files\.length\) setPreparing\(-1\);/);
  const controller = source("webapp/src/features/map/controller/useComposerController.ts");
  assert.match(controller, /useSyncExternalStore\(subscribePicturesPreparing, picturesPreparing\)/);
  assert.match(controller, /if \(!picturesPreparing\(\)\) await/);
  const sheet = source("webapp/src/features/spots/ComposerSheet.tsx");
  assert.match(sheet, /disabled=\{ctx\.saving \|\| ctx\.preparingPictures \|\|/);
  assert.match(sheet, /COMPOSER_PICTURE_COPY\[language\]\.preparing/);
  const copy = source("src/i18n/composerPictureCopy.ts");
  assert.match(copy, /preparing: "Przygotowujemy…"/);
  assert.match(copy, /preparing: "Preparing…"/);
});

test("a profile picture is shrunk before its size check and the crop dialog", () => {
  const picker = source("webapp/src/lib/mediaPicker.ts");
  assert.match(picker, /export const pickProfileImage = \(\) => pickWith\(PICTURE_TYPES\);/);
  assert.match(picker, /const asset = await preparedAsset\(file\);\n  return \{ asset, error: validatePickedMediaAsset\(asset\) \};/);
});

test("captions and replies count characters the way the server does", () => {
  const fields = source("webapp/src/features/spots/ComposerFields.tsx");
  assert.doesNotMatch(fields, /maxLength=/);
  assert.match(fields, /import \{ textLength, withinLimit \} from "@shared\/lib\/text";/);
  assert.match(fields, /\{textLength\(value\)\}\/\{CAPTION_MAX_LENGTH\}/);
  assert.match(fields, /onChange: change, fieldRef/);
  const replies = source("webapp/src/features/spots/InlineReplies.tsx");
  assert.doesNotMatch(replies, /maxLength=/);
  assert.match(replies, /withinLimit\(next, replyBody, REPLY_MAX_LENGTH\)/);
  assert.match(replies, /onChange: setBody,/);
});

test("a new post's draft is kept for the tab and put back after a reload", () => {
  const memory = source("webapp/src/features/map/controller/useComposerDraftMemory.ts");
  assert.match(memory, /window\.sessionStorage\.setItem\(KEY, kept\)/);
  assert.match(memory, /window\.sessionStorage\.removeItem\(KEY\)/);
  assert.match(memory, /c\.composer && !c\.editingSpot && c\.isDraftDirty/);
  assert.match(memory, /if \(kept \|\| c\.composer \|\| wasOpen\.current\) writeKept\(kept\);/);
  assert.match(memory, /if \(!draft \|\| s\.composer\) return;\n    restoreKeptDraft\(s, draft\);/);
  const controller = source("webapp/src/features/map/controller/useComposerController.ts");
  assert.match(controller, /useComposerDraftMemory\(\{ \.\.\.c, startPlacingAt \}\);/);
  const shared = source("src/features/spots/useSpotDraft.ts");
  assert.doesNotMatch(shared, /sessionStorage|window\./);
});

test("the note asking to accept the rules goes once the rules step closes", () => {
  const host = source("webapp/src/features/map/SnackbarHost.tsx");
  assert.match(host, /if \(!ctx\.legalGateOpen\) setItems\(\(queue\) => queue\.filter\(\(item\) => item\.text !== legalRequired\)\);/);
});
