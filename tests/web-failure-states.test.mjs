import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { spotFailureCopy } = await import("../src/features/map/spotDetail/spotFailureCopy.ts");
const { ApiRequestError } = await import("../src/lib/api/ApiRequestError.ts");
const { MAP_COPY } = await import("../src/features/map/mapCopy.ts");

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");
const apiError = (status) => Object.assign(Object.create(ApiRequestError.prototype), { status });

test("a post that fails to open says gone only when the server says so", () => {
  assert.equal(spotFailureCopy(new TypeError("Failed to fetch")), "spotLoadFailed");
  assert.equal(spotFailureCopy(apiError(503)), "spotLoadFailed");
  assert.equal(spotFailureCopy(apiError(500)), "spotLoadFailed");
  // The server answers a missing, expired and hidden post with the same 404,
  // so the line never claims the post expired.
  assert.equal(spotFailureCopy(apiError(404)), "spotUnavailable");
  assert.equal(spotFailureCopy(apiError(403)), "spotUnavailable");
  assert.equal(spotFailureCopy(apiError(410)), "spotUnavailable");
  for (const language of ["pl", "en"]) {
    assert.ok(MAP_COPY[language].spotLoadFailed && MAP_COPY[language].feedStale && MAP_COPY[language].feedStaleOffline);
    assert.equal(MAP_COPY[language].sharedSpotExpired, undefined);
  }
  assert.equal(MAP_COPY.pl.spotUnavailable, "Ten wpis nie jest już dostępny.");
});

test("a post link that did not open leaves the address in place for the map", () => {
  const deepLink = read("../src/features/map/spotDetail/useSpotDeepLink.ts");
  assert.match(deepLink, /setSnack\(MAP_COPY\[language\]\[spotFailureCopy\(error\)\]\);\s*onLinkFailed\?\.\(pending\.spotId\);/);
  assert.match(read("../webapp/src/features/map/controller/useSpotActionsController.ts"), /onLinkFailed: dropFailedLink/);
  const history = read("../webapp/src/features/map/controller/usePanelHistory.ts");
  const drop = history.slice(history.indexOf("export function dropFailedLink"));
  assert.match(drop, /openedWith = null;/, "the link stops counting as an open layer");
  assert.match(drop, /window\.history\.replaceState\(window\.history\.state, "", ROOT_PATH\)/, "replaced, never pushed");
  assert.doesNotMatch(drop.slice(0, drop.indexOf("\n}\n")), /pushState/);
});

test("an older list says so in one quiet line until a load works, with no second toast", () => {
  const loader = read("../src/features/map/feed/feedLoad.ts");
  assert.equal((loader.match(/setFeedStale\(true\)/g) ?? []).length, 2, "both kept-list failures");
  assert.equal((loader.match(/setFeedStale\(false\)/g) ?? []).length, 3, "a load that works, or nothing left to show, clears it");
  assert.match(read("../webapp/src/features/map/SnackbarHost.tsx"), /snack === MAP_COPY\[language\]\.feedLoadFailed\) return;/);
});

test("the web keeps the last runtime switches, so the rail keeps Messages offline", () => {
  assert.match(read("../webapp/src/app/AppRoot.tsx"), /<OperationalFlagsProvider initialFlags=\{initialFlags\} onFlags=\{storeFlags\}>/);
});

test("a pin waiting for its picture draws a plain face, never its letter", () => {
  const images = read("../webapp/src/features/map/spotPinImages.ts");
  const pending = images.indexOf("look.picture && !pinPictureFailed(look.picture)");
  assert.ok(pending > 0 && pending < images.indexOf("ctx.fillText(face.label"), "the plain face comes before any letter");
  assert.match(read("../webapp/src/features/map/pinPictureStore.ts"), /caches\.open\(STORE\)/, "pictures stay across visits");
});

test("a picture that arrives redraws its pins at once, not at the next pan", () => {
  const images = read("../webapp/src/features/map/spotPinImages.ts");
  const update = images.indexOf("map.updateImage(id, image);");
  assert.ok(update > 0 && images.indexOf("map.triggerRepaint()", update) > update);
});
