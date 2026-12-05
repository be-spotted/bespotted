import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const map = (file) => new URL(`../webapp/src/features/map/${file}`, import.meta.url);
const read = (file) => readFileSync(map(file), "utf8");

const fakeTimers = () => {
  const timers = new Map();
  let next = 1;
  globalThis.window = {
    setTimeout: (run, delay) => (timers.set(next, { run, delay }), next++),
    clearTimeout: (id) => timers.delete(id),
    localStorage: { getItem: () => null, setItem: () => undefined },
  };
  return timers;
};

test("a style request that stalls gives up, so the fallback can load", async () => {
  const timers = fakeTimers();
  const { fetchMapStyle } = await import(map("mapStyleSource.ts").href);
  const signals = [];
  globalThis.fetch = (url, { signal }) => {
    signals.push(signal);
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
  };
  const stalled = fetchMapStyle("https://tiles.example/styles/dark");
  await Promise.resolve();
  const [timer] = [...timers.values()];
  assert.ok(timer.delay >= 10_000 && timer.delay <= 20_000);
  timer.run();
  assert.equal(await stalled, null);
  assert.equal(signals[0].aborted, true);
  assert.equal(timers.size, 0);

  const patient = fetchMapStyle("https://tiles.example/styles/dark", { patient: true });
  await Promise.resolve();
  assert.equal(timers.size, 0, "a map drawn from its stored style waits for the network");
  signals[1].dispatchEvent(new Event("abort"));
  assert.equal(await patient, null);
});

test("a map drawn from its stored style keeps its provider on a slow network", () => {
  assert.match(read("mapHandle.ts"), /fetchMapStyle\(provider\.url, \{ patient: !!stored \}\)/);
});

test("the waiting map and the start camera both measure from where the map is made", () => {
  assert.match(read("MapLayerSlot.tsx"), /waitingControls\(openingMapCamera\(\), /);
  const start = read("useStartCamera.ts");
  assert.match(start, /const created = openingMapCamera\(\);/);
  assert.doesNotMatch(start, /const created = map\.getCenter\(\)/);
});

test("a note is rebuilt only when its text changes; its spoken label updates in place", () => {
  const notes = read("useSpotNotes.ts");
  assert.match(notes, /const contentKey = \(content: SpotNoteContent\) => content\.title \?\? "";/);
  assert.match(notes, /existing\.spot = spot;\s+setSpotNoteLabel\(existing\.marker\.getElement\(\), content\.label\);/);
});

test("the open pin is redrawn in place when only its drawing changes", () => {
  const marker = read("useOpenSpotMarker.ts");
  assert.match(marker, /JSON\.stringify\(\[isEventRunning\(target\.spot, now\), pinScale, shift\]\)/);
  assert.doesNotMatch(marker, /target\.spot\.imageUrl/);
  assert.match(marker, /open\.target = target;\s+redraw\(open, now\);/);
  assert.match(marker, /if \(entry\.stopLanding \|\| JSON\.stringify\(look\) === JSON\.stringify\(entry\.look\)\) return;/);
});

test("pictures that failed load again when the network or the page comes back", () => {
  const store = read("pinPictureStore.ts");
  assert.match(store, /window\.addEventListener\("online", retryFailedPictures\)/);
  assert.match(store, /if \(document\.visibilityState === "visible"\) retryFailedPictures\(\);/);
  assert.match(store, /failedKeys\.clear\(\);\s+failedUrls = new BoundedCache/);
});

test("the ghost pin and the layout read the same live pins", () => {
  const section = read("MapLayerSection.tsx");
  assert.match(section, /useGhostSpotPin\(mapInstance, \{[^}]*spots: livePins,/);
});

test("spot features are only asked for once the style has the spot layers", () => {
  const section = read("MapLayerSection.tsx");
  assert.match(section, /SPOT_TAP_LAYERS\.every\(\(layer\) => map\.getLayer\(layer\)\)/);
  assert.equal(section.match(/queryRenderedFeatures/g).length, 1);
});

test("pin images follow the screen's pixel ratio, between 2x and 3x", () => {
  assert.match(read("pinPictureStore.ts"), /Math\.min\(3, Math\.max\(2, Math\.ceil\(window\.devicePixelRatio \|\| 1\)\)\)/);
  assert.match(read("spotPinImages.ts"), /const SCALE = PIN_IMAGE_SCALE;/);
});

// transitionOverlay.ts reaches the web config (import.meta.env), so it is read, not run.
test("the copies keep only their on-screen drawing and free the canvases they drop", () => {
  const overlay = read("transitionOverlay.ts");
  assert.match(overlay, /type CopyImage = \{ version: number; scaled: HTMLCanvasElement \| null \};/);
  assert.match(overlay, /source\.width = source\.height = 0;/);
  assert.match(overlay, /free\(images\.get\(oldest\)\);/);
  assert.match(overlay, /for \(const entry of images\.values\(\)\) free\(entry\);\s+images\.clear\(\);/);
});

test("map startup failure separates WebGL2/init failure from connection failure and avoids a duplicate toast", async () => {
  const { SETTINGS_COPY } = await import("../src/i18n/copySettings.ts");
  const { toastKind } = await import("../src/features/map/view/toastMessages.ts");
  for (const language of ["pl", "en"]) {
    for (const key of ["mapWebglUnavailable", "mapInitFailed"]) {
      const text = SETTINGS_COPY[language][key];
      assert.ok(text.length > 0);
      assert.doesNotMatch(text, /[!–—]|\p{Extended_Pictographic}/u);
      assert.equal(toastKind(text), "error");
    }
  }
  const section = read("MapLayerSection.tsx");
  assert.match(section, /console\.error\([^)]*error\)/);
  assert.match(section, /setMapFailed\(isWebglFailure\(error\) \? "webgl" : "init"\)/);
  assert.match(section, /mapFailed === "webgl" \? ctx\.t\.mapWebglUnavailable : ctx\.t\.mapInitFailed/);
  const catchBlock = section.match(/catch \(error\) \{[^}]*\}/)?.[0] ?? "";
  assert.ok(catchBlock.length > 0);
  assert.doesNotMatch(catchBlock, /setSnack/);
});
