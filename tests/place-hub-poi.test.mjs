import assert from "node:assert/strict";
import test from "node:test";

import { isPlaceHubPoi } from "../src/features/map/placeHubPoi.ts";

test("social places form hubs", () => {
  for (const [placeClass, subclass] of [
    ["park", "park"],
    ["cafe", "cafe"],
    ["restaurant", "restaurant"],
    ["cinema", "cinema"],
    ["castle", "castle"],
    ["art_gallery", "gallery"],
    ["library", "library"],
    ["school", "school"],
    ["college", "university"],
    ["shop", "mall"],
    ["grocery", "supermarket"],
  ]) {
    assert.equal(isPlaceHubPoi(placeClass, subclass), true, `${placeClass}/${subclass}`);
  }
});

test("monuments, statues, small shops and kindergartens do not form hubs", () => {
  for (const [placeClass, subclass] of [
    ["monument", "monument"],
    ["attraction", "attraction"],
    ["playground", "playground"],
    ["pitch", "pitch"],
    ["shop", "kiosk"],
    ["grocery", "deli"],
    ["school", "kindergarten"],
    ["art_gallery", "artwork"],
    ["art_gallery", "art"],
    ["library", "books"],
    ["music", "musical_instrument"],
    ["castle", "ruins"],
  ]) {
    assert.equal(isPlaceHubPoi(placeClass, subclass), false, `${placeClass}/${subclass}`);
  }
});
