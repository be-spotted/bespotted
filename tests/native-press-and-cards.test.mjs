import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { swipeBetween } = await import("../src/features/map/feed/cardSwipe.ts");
const { pressMotion } = await import("../src/ui/tokens/pressMotion.ts");
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the card row swipe is shared by the web and the app, and runs as a worklet", () => {
  const stops = [
    { id: "a", left: 0 },
    { id: "b", left: 300 },
    { id: "c", left: 500 },
    { id: "d", left: 500 },
  ];
  assert.deepEqual(swipeBetween(stops, 150), { leftId: "a", rightId: "b", share: 0.5 });
  assert.deepEqual(swipeBetween(stops, 500), { leftId: "b", rightId: "c", share: 1 });
  assert.equal(swipeBetween(stops, -10), null);
  assert.match(source("src/features/map/feed/cardSwipe.ts"), /export function swipeBetween[^{]*\{\n\s*"worklet";/);
  assert.match(source("webapp/src/features/map/cardSwipe.ts"), /from "@shared\/features\/map\/feed\/cardSwipe"/);
});

test("the card row writes its swipe for the map on the UI thread and ticks on each new card", () => {
  const contract = source("src/features/map/shell/feedCardRow.ts");
  assert.match(contract, /export const cardRowSwipe = makeMutable<CardSwipe \| null>\(null\)/);
  const row = source("src/features/map/view/FeedCardRow.tsx");
  assert.match(row, /cardRowSwipe\.value = swipeBetween\(rowStops\.value, x\)/);
  assert.match(row, /if \(!reduced\) cardRowSwipe\.value/);
  assert.match(row, /onMomentumEnd:[\s\S]*cardRowSwipe\.value = null;/);
  assert.match(row, /runOnJS\(playHaptic\)\(CARD_SNAP\)/);
});

test("the card in view lies 4px higher, and a press tints the card and gives way", () => {
  const card = source("src/features/map/view/FeedCard.tsx");
  assert.match(card, /const NEIGHBOUR_DROP = 4;/);
  assert.match(card, /translateY: interpolate\(share, \[0, 1\], \[0, NEIGHBOUR_DROP\]/);
  assert.match(card, /interpolateColor\(pressed\.value, \[0, 1\], \[base, hover\]\)/);
  assert.match(card, /NEIGHBOUR_SCALE\], Extrapolation\.CLAMP\) \* press\.scale\.value/);
  assert.doesNotMatch(card, /boxShadow|elevation|shadowOpacity/, "no shadow over the map");
});

test("controls that read as objects give way under the finger, from the shared numbers", () => {
  const scale = source("src/ui/motion/usePressScale.ts");
  assert.match(scale, /from "\.\.\/tokens\/pressMotion"/);
  assert.match(scale, /withDelay\(delay, withTiming\(pressMotion\.scale, DOWN\)\)/);
  assert.match(scale, /withSpring\(1, SPRING\)/);
  assert.match(scale, /pressMotion\.touchSlopPx/);
  assert.match(scale, /if \(reduced \|\| press\.current\.off\) return;/);
  assert.equal(pressMotion.scale, 0.96);
  for (const path of [
    "src/ui/controls/Button.tsx",
    "src/ui/controls/IconButton.tsx",
    "src/ui/controls/Pill.tsx",
    "src/features/spots/actions/PostActionButton.tsx",
  ]) {
    const control = source(path);
    assert.match(control, /<AnimatedPressable/, path);
    assert.match(control, /withPressScale\(press\.handlers, scale\.handlers, onPress\)/, path);
    assert.doesNotMatch(control, /\n\s+onPress=\{onPress\}/, `${path}: onPress goes through withPressScale`);
  }
  // Rows and tabs only tint.
  assert.doesNotMatch(source("src/ui/lists/ListRow.tsx"), /usePressScale/);
});

test("a press on a feed video is the player's: the row neither tints nor opens", () => {
  assert.match(source("src/features/map/view/FeedSpotMedia.tsx"), /<View onStartShouldSetResponder=\{claimTouch\}>/);
});

test("a thanks turned on is answered by the heart, not when taken back, for your own post or with reduced motion", () => {
  const like = source("src/features/spots/actions/LikeButton.tsx");
  assert.match(like, /setAnswer\(liked && !own && !reduced \? Date\.now\(\) : 0\)/);
  assert.match(like, /iconAnswer=\{answer \? <ThanksAnswer key=\{answer\}/);
  const answer = source("src/features/spots/actions/ThanksAnswer.tsx");
  assert.match(answer, /from "\.\.\/\.\.\/\.\.\/ui\/tokens\/thanksMotion"/);
  assert.match(answer, /useSharedValue<number>\(fromScale\)/);
  assert.match(answer, /withSpring\(1, SPRING\)/);
  assert.match(answer, /\(\(index \+ 0\.25\) \/ sparks\.count\) \* Math\.PI \* 2/);
});
