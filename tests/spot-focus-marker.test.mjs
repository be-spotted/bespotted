import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { register } from "node:module";
import test from "node:test";

register("./support/location-hook/loader.mjs", import.meta.url);

const { flyToSpot, spotFocusZoom } = await import("../src/features/map/spotFocus.ts");
const { SPOT_RICH_MARKER_MIN_ZOOM } = await import("../src/features/map/spotLocationLayout.ts");

const root = new URL("../", import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), "utf8");

test("a focused spot is never shown farther out than the rich marker zoom", () => {
  assert.equal(spotFocusZoom(null), SPOT_RICH_MARKER_MIN_ZOOM);
  assert.equal(spotFocusZoom(undefined), SPOT_RICH_MARKER_MIN_ZOOM);
  assert.equal(spotFocusZoom(Number.NaN), SPOT_RICH_MARKER_MIN_ZOOM);
  assert.equal(spotFocusZoom(11.2), SPOT_RICH_MARKER_MIN_ZOOM);
  assert.equal(spotFocusZoom(17.5), 17.5);
});

test("flyToSpot jumps once to the spot, keeping a closer zoom, with no native call", () => {
  const calls = [];
  const camera = { current: { flyTo: (options) => calls.push(options) } };
  flyToSpot(camera, { current: 17.2 }, { latitude: 52.1, longitude: 21.2 });
  assert.deepEqual(calls, [{ center: [21.2, 52.1], zoom: 17.2, duration: 0 }]);
});

test("flyToSpot is safe before the zoom or the camera exist", () => {
  const calls = [];
  const camera = { current: { flyTo: (options) => calls.push(options) } };
  flyToSpot(camera, { current: null }, { latitude: 1, longitude: 2 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].zoom, SPOT_RICH_MARKER_MIN_ZOOM);
  flyToSpot({ current: null }, { current: 12 }, { latitude: 1, longitude: 2 });
});

test("mobile: opening a post leaves the map where it is; only a link or a notification moves it (H12)", () => {
  const detail = read("src/features/map/spotDetail/useSpotDetail.ts");
  const open = detail.slice(detail.indexOf("const openSpotDetail"), detail.indexOf("const showLinkedSpot"));
  assert.match(open, /noteLocationInteraction\(\);\s+setSelected\(spot\);\s+setSpotOpenRequest/);
  assert.doesNotMatch(open, /camera/);
  assert.match(detail, /openSpotDetail\(spot\);\s+camera\.current\?\.easeTo\(\{ center: \[spot\.longitude, spot\.latitude\], duration: LINK_MOVE_MS \}\);/);
  assert.match(detail, /showSpot: showLinkedSpot,/);
  const deepLink = read("src/features/map/spotDetail/useSpotDeepLink.ts");
  assert.doesNotMatch(deepLink, /flyTo/);
  const search = read("src/features/map/search/useSuggestionSelection.ts");
  assert.doesNotMatch(search, /flyTo/);
  const feed = read("src/features/map/view/FeedSpotItem.tsx");
  assert.doesNotMatch(feed, /flyTo/);
  assert.doesNotMatch(feed, /openReplies/);
  assert.equal(feed.match(/openSpotDetail\(item\)/g)?.length, 1);
  assert.match(feed, /<PostActionButton icon="comment-outline"[^>]*onPress=\{open\}/);
  assert.doesNotMatch(detail + read("src/features/map/MapScreen.tsx"), /getZoom/);
  const notification = read("src/features/map/MapScreen.tsx");
  assert.match(notification, /noteLocationInteraction\(\);\s+flyToSpot\(camera, mapZoomRef, spot\);/);
  assert.doesNotMatch(notification, /camera\.current\?\.flyTo/);
});

test("mobile: the marked pin is the card in view, also after a post was open (I03)", () => {
  const layer = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(layer, /markedSpotId: markedPinId\(feedCardId, ctx\.feedSheetLevel\),/);
  // A swipe of the card row renders the map, not the map screen.
  assert.match(layer, /const feedCardId = useDeferredValue\(useFeedCardId\(\)\);/);
  assert.match(read("src/features/map/view/FeedSection.tsx"), /feedCardMark\.set\(spot\?\.id \?\? null\)/);
  assert.match(layer, /mapZoomRef\.current = zoom;/);
  assert.match(read("src/features/map/view/useSpotOverlays.tsx"), /<OpenSpotSource/);
  for (const path of ["src/features/map/MapScreen.tsx", "src/features/map/view/mapLayerContext.ts", "src/features/map/view/MapLayerSection.tsx"]) {
    assert.doesNotMatch(read(path), /useMarkedSpot|clearMarkedSpot|ctx\.markedSpotId/, path);
  }
});

test("mobile: the post has one share button and the reply field grows with the text", () => {
  const detail = read("src/features/map/view/SpotDetailSheet.tsx");
  assert.equal(detail.match(/shareSpot\(spot\)/g)?.length, 1);
  const input = read("src/features/map/replies/ReplyInput.tsx");
  assert.match(input, /multiline/);
  assert.match(input, /maxLength = REPLY_MAX_LENGTH,/);
  assert.match(input, /maxLength=\{maxLength\}/);
  assert.match(input, /maxHeight: FIELD\.maxHeight/);
  assert.match(input, /returnKeyType="send"/);
  assert.match(input, /submitBehavior="submit"/);
  assert.match(input, /onSubmitEditing=\{onSubmit\}/);
  const composer = read("src/features/map/replies/ReplyComposer.tsx");
  assert.match(composer, /<ReplyInput/);
  assert.match(composer, /const send = \(\) => void ctx\.sendReply\(\);/);
  assert.match(composer, /onSubmit=\{send\}/);
  assert.doesNotMatch(composer, /^\s*<TextInput/m);
});
