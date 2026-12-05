import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { pinLandMotion } = await import(new URL("../src/ui/tokens/pinLandMotion.ts", import.meta.url).href);
// By URL, so the app's type check does not follow them into the web app.
const { createWebHaptics, WEB_HAPTIC_MS } = await import(new URL("../webapp/src/lib/haptics.ts", import.meta.url).href);
const { createActionHaptic } = await import(new URL("../webapp/src/features/map/actionHaptic.ts", import.meta.url).href);

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("each kind is one short pulse", () => {
  const pulses = [];
  const play = createWebHaptics((ms) => pulses.push(ms));
  for (const kind of Object.keys(WEB_HAPTIC_MS)) play(kind);
  assert.deepEqual(pulses, Object.values(WEB_HAPTIC_MS));
  assert.ok(pulses.every((ms) => ms >= 5 && ms <= 20), "a tick, not a buzz");
});

test("a browser without vibration, or one that blocks it, changes nothing", () => {
  assert.doesNotThrow(() => createWebHaptics(null)("toggle"));
  const blocked = createWebHaptics(() => {
    throw new Error("blocked");
  });
  assert.doesNotThrow(() => blocked("publish"));
});

test("an action is felt at once", () => {
  const played = [];
  const play = createActionHaptic((kind) => played.push(kind), { held: () => "a" });
  play("toggle");
  play("send");
  assert.deepEqual(played, ["toggle", "send"]);
});

test("a post with no landing is felt when it is published", async () => {
  const played = [];
  createActionHaptic((kind) => played.push(kind), { held: () => null })("publish");
  assert.deepEqual(played, [], "the landing is marked after the event");
  await Promise.resolve();
  assert.deepEqual(played, ["publish"]);
});

test("a post whose pin lands leaves the pulse to the landing", async () => {
  const played = [];
  let held = null;
  createActionHaptic((kind) => played.push(kind), { held: () => held })("publish");
  held = "a";
  await Promise.resolve();
  assert.deepEqual(played, []);
  const landing = read("../webapp/src/features/map/playPinLanding.ts");
  assert.match(landing, /setTimeout\(\(\) => playHaptic\("publish"\), dropMs\)/);
  assert.match(landing, /clearTimeout\(touch\)/);
  assert.ok(pinLandMotion.dropMs > 0);
});

test("the web answers the same events as the app, the sheet stop and the card row", () => {
  const core = read("../webapp/src/features/map/controller/useCoreController.ts");
  assert.match(core, /withActionHaptics\(session\.track, playActionHaptic\)/);
  assert.match(core, /\.\.\.session,[\s\S]+\n    track,\n    windowHeight,/, "the wrapped track replaces the session's");
  assert.match(core, /if \(previous !== level\) \{\s+playHaptic\("sheetStop"\);/);
  const row = read("../webapp/src/features/map/useFeedCardFocus.ts");
  assert.match(row, /feltCard\.current \?\?= rowRef\.current\.memory\.current\.cardId/);
  assert.match(row, /if \(!feltCard\.current \|\| quiet\.current \|\| !id \|\| id === feltCard\.current\) return;\s+feltCard\.current = id;\s+playHaptic\("cardSnap"\);/);
  assert.match(row, /cardSwipe\.set\(null\);\s+feltCard\.current = null;/);
});
