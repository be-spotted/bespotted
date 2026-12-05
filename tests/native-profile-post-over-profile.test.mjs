import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { profilePlace, staysUnderPost } = await import("../src/features/map/profile/profileUnderPost.ts");
const { layerBackStep, topLayer } = await import("../src/features/map/navigation/layerStack.ts");
const { mapOpenLayers } = await import("../src/features/map/navigation/mapLayers.ts");
const { layersOf, NO_LAYERS } = await import("../src/features/map/navigation/backStack.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const PROFILE = { id: "a" };
const POST = { id: "p1" };

const layersFor = (state, previous) =>
  layersOf(
    { selected: state.selected, viewingProfile: PROFILE, phoneTopic: null },
    { spot: !!state.selected, profile: state.profileOpen },
    { spot: !!previous.selected, profile: previous.profileOpen },
  );

// One React render of the map screen and the effects after it: the profile
// sheet's latch first (a child), then the layer back (MapScreen), batched.
function run(previous, state, { back }, stack, shownBefore) {
  const shown = layersFor(state, previous);
  const place = profilePlace(state.profileOpen, state.leftForPost);
  let next = { ...state };
  if (state.leftForPost && !staysUnderPost(state.leftForPost, state.profileOpen, !!state.selected)) next.leftForPost = false;
  const step = layerBackStep(stack, { previous: shownBefore, next: shown, back, reset: false }, { layers: shownBefore });
  if (step.restore?.layers.sheet === "profile:a") next = { ...next, profileOpen: true };
  return { place, shown, next, stack: step.stack };
}

const settle = (previous, state, flags, stack, shownBefore) => {
  const places = [];
  let before = previous;
  let current = state;
  let layers = shownBefore;
  let back = flags.back;
  for (let render = 0; render < 4; render += 1) {
    const result = run(before, current, { back }, stack, layers);
    places.push(result.place);
    stack = result.stack;
    back = false;
    if (JSON.stringify(result.next) === JSON.stringify(current)) return { places, state: current, stack, layers: result.shown };
    before = current;
    current = result.next;
    layers = result.shown;
  }
  throw new Error("did not settle");
};

test("a post opened from a profile row grows over the profile, which is never drawn away on the way", () => {
  const onProfile = { profileOpen: true, leftForPost: false, selected: null };
  const profileLayers = { spot: null, sheet: "profile:a", topic: null };
  const tapped = { profileOpen: false, leftForPost: true, selected: POST };
  const opened = settle(onProfile, tapped, { back: false }, [], profileLayers);
  assert.deepEqual(opened.places, ["underPost"]);
  assert.deepEqual(opened.layers, { spot: "p1", sheet: null, topic: null });
  assert.deepEqual(opened.stack, [{ layers: profileLayers }]);
  assert.equal(topLayer(mapOpenLayers({ postOpen: true, profileOpen: false })), "post");

  const closedPost = { ...opened.state, selected: null };
  const back = settle(opened.state, closedPost, { back: true }, opened.stack, opened.layers);
  assert.ok(!back.places.includes(null), `drawn away on Back: ${back.places}`);
  assert.equal(back.places.at(-1), "open");
  assert.deepEqual(back.state, { profileOpen: true, leftForPost: false, selected: null });
  assert.deepEqual(back.stack, []);
});

test("a post left some other way takes the profile under it with it", () => {
  assert.equal(staysUnderPost(true, false, false), false);
  assert.equal(staysUnderPost(true, true, true), false);
  assert.equal(staysUnderPost(true, false, true), true);
  assert.equal(staysUnderPost(false, false, true), false);
  assert.equal(profilePlace(false, false), null);
  assert.equal(profilePlace(true, true), "open");
  assert.equal(profilePlace(false, true), "underPost");
});

test("the profile sheet keeps itself drawn under the post it opened", () => {
  const sheet = read("src/features/map/view/ProfileSheet.tsx");
  assert.match(sheet, /openSpotDetail: \(spot\) => \{\s*onLeaveForPost\(true\);\s*leave\(false\);/);
  assert.match(sheet, /pointerEvents=\{under \? "none" : "box-none"\}/);
  assert.match(sheet, /importantForAccessibility=\{under \? "no-hide-descendants" : "auto"\}/);
  assert.match(sheet, /underPost: \{ zIndex: -1 \}/);
  const host = read("src/features/map/view/PortalHost.tsx");
  assert.ok(host.indexOf("<PostDetailSlot") < host.indexOf("<ProfileSlot"), "the profile is drawn above the post");
});
