import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// Android 15 and later count the system bars in the window's height while the
// app's own view stays between them. Layout that fills the screen reads the
// measured frame, or the list's top hides under the status bar.
test("full-screen layout reads the measured frame, not the window height", () => {
  for (const path of [
    "src/features/map/MapScreen.tsx",
    "src/features/map/view/SearchSection.tsx",
    "src/ui/overlays/useSheetGrow.ts",
    "src/ui/overlays/GrowLeadPlates.tsx",
    "src/ui/overlays/Menu.tsx",
    "src/features/messages/ReactionMenu.tsx",
    "src/features/moderation/FeedbackNote.tsx",
    "src/features/spots/PostMedia.tsx",
    "src/features/map/view/useStartCamera.ts",
  ]) {
    const source = read(path);
    assert.match(source, /useSafeAreaFrame\(\)/, path);
    assert.doesNotMatch(source, /useWindowDimensions/, path);
  }
  assert.doesNotMatch(read("src/ui/overlays/Dialog.tsx"), /useWindowDimensions/);
  // Outside a render the open post's photo size and the start area take the
  // frame the map screen measured, not Dimensions.
  for (const path of ["src/features/spots/postPreload.ts", "src/features/map/view/startCameraStore.ts"]) {
    assert.doesNotMatch(read(path), /Dimensions/, path);
  }
});
