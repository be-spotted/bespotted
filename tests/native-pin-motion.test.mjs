import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { pinOutFrame } = await import(new URL("../src/features/map/pinExpiry.ts", import.meta.url).href);
const { breathingPins } = await import(new URL("../src/features/map/pinBreathPins.ts", import.meta.url).href);
const { pinBreathMotion } = await import(new URL("../src/ui/tokens/pinBreathMotion.ts", import.meta.url).href);

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("the pin clock, the live pins and the breath pins are shared by the web and the app", () => {
  for (const file of ["useMapLayout.ts", "useMeetupBreath.ts"]) {
    assert.match(read(`../webapp/src/features/map/${file}`), /from "@shared\/features\/map\/usePinClock";/);
  }
  assert.match(read("../webapp/src/features/map/MapLayerSection.tsx"), /import \{ useLivePins \} from "@shared\/features\/map\/pinExpiry";/);
  assert.match(read("../webapp/src/features/map/pinBreath.ts"), /export \{ breathDelayMs, breathingPins \} from "@shared\/features\/map\/pinBreathPins";/);
  const now = Date.parse("2026-11-30T18:00:00Z");
  const running = (id) => ({ id, isMeetup: true, meetupStartsAt: new Date(now - 60_000).toISOString(), expiresAt: new Date(now + 3_600_000).toISOString() });
  const many = Array.from({ length: 20 }, (_, index) => running(`m${index}`));
  assert.equal(breathingPins(many, now).length, pinBreathMotion.maxPins);
});

test("the pin going out is a worklet the app's views can run on the UI thread", () => {
  const expiry = read("../src/features/map/pinExpiry.ts");
  assert.match(expiry, /export const pinOutFrame = \(share: number\) => \{\s*"worklet";/);
  assert.deepEqual(pinOutFrame(0), { scale: [1, 1], alpha: 1 });
  const end = pinOutFrame(1);
  assert.equal(end.alpha, 0);
  assert.deepEqual(end.scale, [0, 0]);
});

test("the native map redraws its pins at the pin clock and keeps an ended pin until its copy stands", () => {
  const section = read("../src/features/map/view/MapLayerSection.tsx");
  assert.match(section, /const goingOut = usePinsGoingOut\(ctx\.mapSpotsWithMetrics, reduced\);/);
  assert.match(section, /const pinClock = usePinClock\(goingOut\.mapSpots\);/);
  assert.match(section, /spots: goingOut\.mapSpots,\s*clock: pinClock,/);
  assert.match(section, /spots: goingOut\.overlaySpots,/);
  const layouts = read("../src/features/map/view/useLevelLayouts.ts");
  assert.match(layouts, /\}, \[clock, language, layouts, level\]\);/);
  assert.match(read("../src/features/map/view/SpotLandingMarker.tsx"), /const now = useMemo\(\(\) => Date\.now\(\), \[spot, clock\]\);/);
  assert.match(read("../src/features/map/view/OpenSpotSource.tsx"), /\}, \[clock, dx, dy, language, spot\]\);/);

  const hook = read("../src/features/map/view/usePinsGoingOut.ts");
  assert.match(hook, /const ended = reduced \? \[\] : before\.filter\(\(spot\) => !kept\.has\(spot\.id\) && pinExpiry\.goingOut\(spot\.id, now\)\);/);
  assert.match(hook, /mapSpots: waiting\.length \? \[\.\.\.live, \.\.\.waiting\] : live,/);

  const copy = read("../src/features/map/view/PinOutMarker.tsx");
  assert.match(copy, /onShown\(spot\.id\);[\s\S]*?withDelay\(\s*PIN_OUT_HANDOVER_MS,/);
  assert.match(copy, /const frame = pinOutFrame\(out\.value\);/);
  assert.doesNotMatch(copy, /useState/, "no render per frame");
});

test("running meetups breathe in step on one shared value, the open pin has no motion", () => {
  const ring = read("../src/features/map/view/BreathRing.tsx");
  assert.match(ring, /withRepeat\(withTiming\(1, \{ duration: pinBreathMotion\.halfMs, easing: IN_OUT \}\), -1, true\)/);
  assert.match(ring, /if \(!active\) return;/);
  const section = read("../src/features/map/view/MapLayerSection.tsx");
  assert.match(section, /reduced \|\| !levels\.layout \? NO_SPOTS : breathingPins\(levels\.layout\.pins, Date\.now\(\)\)/);
  assert.match(section, /const breath = useBreath\(breathing\.length > 0\);/);
  assert.doesNotMatch(read("../src/features/map/view/useSpotOverlays.tsx"), /breath/);
  const markers = read("../src/features/map/view/PinMotionMarkers.tsx");
  assert.match(markers, /\.filter\(\(spot\) => !away\.has\(spot\.id\) && !goingOut\.isGoingOut\(spot\.id\)\)/);
  assert.match(markers, /const tipToDisk = SPOT_PIN\.MIDDLE \* SPOT_PIN_SCALE;/);
});

test("a published post lands on the native map, felt as it touches", () => {
  const screen = read("../src/features/map/MapScreen.tsx");
  assert.match(screen, /withActionHaptics\(session\.track, playHaptic, pinLanding\)/);
  assert.match(screen, /const showPublished = usePublishedLanding\(useShowSpotOnMap\(ctx as ShowSpotOnMapInput\)\);/);
  assert.match(screen, /showPublished \}\)\),/);
  assert.match(read("../src/features/map/view/usePublishedLanding.ts"), /if \(!reduced\) pinLanding\.mark\(spot\.id\);\s*showOnMap\(spot\);/);
  const landing = read("../src/features/map/view/usePinLanding.ts");
  assert.match(landing, /const \[waiting\] = useState\(\(\) => !reduced && pinLanding\.waiting\(id\)\);/);
  assert.match(landing, /if \(reduced \|\| !pinLanding\.take\(id\)\)/);
  assert.match(landing, /if \(finished\) runOnJS\(feelTouch\)\(\);/);
  const section = read("../src/features/map/view/MapLayerSection.tsx");
  assert.match(section, /const landingId = useSyncExternalStore\(pinLanding\.subscribe, pinLanding\.held\);/);
});

test("the publish tick waits for a landing when one is marked", async () => {
  const { withActionHaptics } = await import(new URL("../src/features/map/actionHaptics.ts", import.meta.url).href);
  const played = [];
  let held = null;
  const track = withActionHaptics(() => {}, (kind) => played.push(kind), { held: () => held });
  // The landing is marked right after the event, in the same task.
  track("spot_created");
  held = "new";
  track("spot_like_toggled");
  await Promise.resolve();
  assert.deepEqual(played, ["toggle"]);
  held = null;
  track("spot_created");
  await Promise.resolve();
  assert.deepEqual(played, ["toggle", "publish"]);
});

test("the open pin is drawn by the map, still, so it never moves apart from it", () => {
  const overlays = read("../src/features/map/view/useSpotOverlays.tsx");
  assert.match(overlays, /<OpenSpotSource\s+spot=\{landing \? null : openPin\}/);
  assert.match(overlays, /!input\.isGoingOut\(markedSpot\.id\) \? markedSpot : null/);
  const source = read("../src/features/map/view/OpenSpotSource.tsx");
  assert.match(source, /<GeoJSONSource id="open-spot" data=\{json\}>/);
  assert.match(source, /const spread: \[number, number\] = \[dx \/ OPEN_PIN_SCALE, dy \/ OPEN_PIN_SCALE\];/);
  assert.doesNotMatch(source, /<Marker|reanimated|transition/);
  const landing = read("../src/features/map/view/SpotLandingMarker.tsx");
  assert.doesNotMatch(landing, /cardRowSwipe|withTiming|pinOutFrame/);
});
