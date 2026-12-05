import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { pinOutMotion } = await import(new URL("../src/ui/tokens/pinOutMotion.ts", import.meta.url).href);
// By URL, so the app's type check does not follow them into the web app.
const { createPinExpiry, justEnded, livePins, nextExpiryAt, pinOutFrame } = await import(
  new URL("../src/features/map/pinExpiry.ts", import.meta.url).href
);
const { playPinOut } = await import(new URL("../webapp/src/features/map/playPinOut.ts", import.meta.url).href);

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const NOW = Date.parse("2026-11-29T12:00:00Z");
const at = (ms) => new Date(NOW + ms).toISOString();
const post = (id, endsIn) => ({ id, expiresAt: endsIn === null ? null : at(endsIn) });

test("the clock waits for the next post that ends", () => {
  const spots = [post("old", -5000), post("soon", 8000), post("later", 60000), post("never", null)];
  assert.equal(nextExpiryAt(spots, NOW), NOW + 8000);
  assert.equal(nextExpiryAt([post("old", -1), post("never", null)], NOW), null);
});

test("a post whose time ended leaves the map list, and a list with none is the same list", () => {
  const spots = [post("a", 1000), post("b", null)];
  assert.equal(livePins(spots, NOW), spots, "the same array, so the layout is not made again");
  assert.deepEqual(livePins(spots, NOW + 1000).map((spot) => spot.id), ["b"]);
});

test("only a post that ended just now is seen going out", () => {
  const spots = [post("now", -200), post("slept", -pinOutMotion.lateMs - 1), post("live", 500)];
  assert.deepEqual(justEnded(spots, NOW), ["now"]);
  const expiry = createPinExpiry();
  expiry.mark(["now"], NOW);
  assert.equal(expiry.goingOut("now", NOW + 100), true);
  assert.equal(expiry.goingOut("live", NOW + 100), false);
  assert.equal(expiry.goingOut("now", NOW + pinOutMotion.lateMs), false, "a later change of the map only fades");
});

test("the pin draws in, then sinks into its tip and fades on the way", () => {
  const { drawIn, fadeFromShare } = pinOutMotion;
  assert.deepEqual(pinOutFrame(0), { scale: [1, 1], alpha: 1 });
  assert.deepEqual(pinOutFrame(drawIn.share), { scale: [drawIn.x, drawIn.y], alpha: 1 });
  assert.equal(pinOutFrame(fadeFromShare).alpha, 1);
  const end = pinOutFrame(1);
  assert.deepEqual([...end.scale, end.alpha], [0, 0, 0]);
  let last = pinOutFrame(drawIn.share);
  for (let share = drawIn.share + 0.05; share <= 1; share += 0.05) {
    const frame = pinOutFrame(share);
    assert.ok(frame.scale[1] < last.scale[1] && frame.alpha <= last.alpha, `still going down at ${share}`);
    last = frame;
  }
  assert.ok(drawIn.x < 1 && drawIn.y > 1 && drawIn.y < 1.06, "it draws in a little: no bounce");
  assert.deepEqual(pinOutFrame(2), pinOutFrame(1), "held at the end while the map waits for its data");
});

test("an open pin plays the same way out on its own canvas and is gone once", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const animations = [];
  const canvas = {
    animate: (keyframes, options) => {
      const animation = { keyframes, options, cancelled: false, cancel: () => (animation.cancelled = true) };
      animations.push(animation);
      return animation;
    },
  };
  let gone = 0;
  const stop = playPinOut(canvas, () => (gone += 1));
  const [sink, fade] = animations;
  const { drawIn, fadeFromShare, ms } = pinOutMotion;
  assert.deepEqual(sink.keyframes.transform, ["scale(1, 1)", `scale(${drawIn.x}, ${drawIn.y})`, "scale(0, 0)"]);
  assert.deepEqual(sink.keyframes.offset, [0, drawIn.share, 1]);
  assert.equal(sink.options.composite, "add", "over the open size its class gives it");
  assert.deepEqual(fade.keyframes, { opacity: [1, 1, 0], offset: [0, fadeFromShare, 1] });
  assert.equal(sink.options.duration, ms);
  t.mock.timers.tick(ms);
  assert.equal(gone, 1);
  stop();
  assert.equal(gone, 1);
});

test("the map takes the pin off at its moment and the transitions draw it going out", () => {
  const section = read("../webapp/src/features/map/MapLayerSection.tsx");
  assert.match(section, /const livePins = useLivePins\(ctx\.mapSpotsWithMetrics\);/);
  assert.match(section, /useMapLayout\(mapInstance, \{\s+spots: livePins,/);
  const hook = read("../webapp/src/features/map/useGroupTransitions.ts");
  assert.match(hook, /out: motion\.kind === "disappear" && marker\.shape === "pin" && pinExpiry\.goingOut\(marker\.key, Date\.now\(\)\)/);
  const runner = read("../webapp/src/features/map/groupTransitions.ts");
  assert.match(runner, /duration: spec\.out \? pinOutMotion\.ms : duration/);
  assert.match(runner, /if \(copy\.spec\.out\) \{[\s\S]+?pinOutFrame\(\(now - copy\.start\) \/ copy\.duration\)/);
  const overlay = read("../webapp/src/features/map/transitionOverlay.ts");
  assert.match(overlay, /const tip = height - PIN_ANCHOR_OFFSET \* pinScale \* ratio;/);
  assert.match(overlay, /const scaledTop = top \+ tip \* \(1 - frame\.scale\[1\]\);/);
  const open = read("../webapp/src/features/map/useOpenSpotMarker.ts");
  assert.match(open, /if \(open && pinExpiry\.goingOut\(open\.target\.key, now\)\) goOut\(open\);\s+else if \(open && moving\) dropNow\(open\);/);
  assert.match(open, /!canvas \|\| prefersReducedMotion\(\) \? gone : playPinOut\(canvas, gone\)/);
});
