import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const { makeSymbolManagerLazy, releaseAfterDelete } = await import("../scripts/patch-maplibre-gestures.mjs");
const require = createRequire(import.meta.url);
const { skipEqualInputMode } = require("../plugins/withKeyboardControllerInsets.js");

const module = (path) => readFileSync(new URL(`../node_modules/${path}`, import.meta.url), "utf8");

// MapLibre's annotation manager asked the render thread what is under the
// finger on every event of a pan, and the UI thread waited for it.
test("the map's annotation manager exists only while a pin needs it", () => {
  const components = "@maplibre/maplibre-react-native/android/src/main/java/org/maplibre/reactnative/components";
  const view = makeSymbolManagerLazy(module(`${components}/mapview/MLRNMapView.kt`));
  assert.equal(makeSymbolManagerLazy(view), view);
  assert.match(view, /if \(symbolManager == null\) createSymbolManager\(mapLibreMap!!\.style!!\)/);
  assert.match(view, /removeOnMapLongClickListener\(this\)\s+symbolManager = SymbolManager\(this, this\.mapLibreMap!!, style\)\n/);
  // A layer id given to the manager must be another manager's: a style layer
  // there crashed the app with the first pin (device test 4, I01 and I02).
  assert.doesNotMatch(view, /SymbolManager\(this, this\.mapLibreMap!!, style,/);
  assert.doesNotMatch(view, /\n            createSymbolManager\(style\)\n/);
  assert.equal(view.match(/createSymbolManager\(/g)?.length, 2);
  const pin = releaseAfterDelete(module(`${components}/annotations/pointannotation/MLRNPointAnnotation.kt`));
  assert.match(pin, /delete\(mAnnotation\)\s+map\.releaseSymbolManager\(\)/);
});

// Opening and closing a post relaid the window out for an input mode that
// was already the same.
test("an input mode that adjusts the same way is not set again", () => {
  const source = module(
    "react-native-keyboard-controller/android/src/main/java/com/reactnativekeyboardcontroller/modules/KeyboardControllerModuleImpl.kt",
  );
  const patched = skipEqualInputMode(source);
  assert.match(patched, /windowSoftInputMode xor mode\) and android\.view\.WindowManager\.LayoutParams\.SOFT_INPUT_MASK_ADJUST != 0/);
  assert.equal(skipEqualInputMode(patched), patched);
  assert.throws(() => skipEqualInputMode("nothing"));
});
