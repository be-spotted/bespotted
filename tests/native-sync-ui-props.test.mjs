import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("Reanimated applies transform and opacity on Android's UI thread at once, not with the next React commit", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(pkg.reanimated?.staticFeatureFlags?.ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS, true);
});
