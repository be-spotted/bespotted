import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { pinBreathMotion } = await import(new URL("../src/ui/tokens/pinBreathMotion.ts", import.meta.url).href);
// By URL, so the app's type check does not follow it into the web app.
const { breathDelayMs, breathFrame, breathingPins, breathRing } = await import(
  new URL("../webapp/src/features/map/pinBreath.ts", import.meta.url).href
);

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const HOUR = 3_600_000;
const now = new Date(2026, 10, 29, 18, 0).getTime();
const iso = (time) => new Date(time).toISOString();
const meetup = (id, startsIn) => ({
  id,
  isMeetup: true,
  meetupAt: null,
  meetupStartsAt: iso(now + startsIn),
  expiresAt: iso(now + startsIn + 6 * HOUR),
});
const post = { id: "post", isMeetup: false, meetupAt: null, meetupStartsAt: null, expiresAt: iso(now + HOUR) };

test("only a meetup that is running now breathes", () => {
  const pins = [meetup("soon", HOUR), meetup("running", -HOUR), post, meetup("just", -1000), meetup("over", -7 * HOUR)];
  assert.deepEqual(breathingPins(pins, now).map((pin) => pin.id), ["running", "just"]);
});

test("at most 12 pins breathe at once", () => {
  const pins = Array.from({ length: 30 }, (_, index) => meetup(`m${index}`, -HOUR));
  assert.equal(breathingPins(pins, now).length, pinBreathMotion.maxPins);
  assert.equal(pinBreathMotion.maxPins, 12);
});

test("every ring is in step: a ring made later starts where the breath is", () => {
  const whole = pinBreathMotion.halfMs * 2;
  assert.equal(breathDelayMs(0), -0);
  assert.equal(breathDelayMs(whole * 7 + 400), -400);
  // Two rings made 900ms apart are at the same point of the breath at any time.
  const at = (madeAt, time) => (time - madeAt - breathDelayMs(madeAt)) % whole;
  assert.equal(at(10_000, 20_000), at(10_900, 20_000));
});

// A stand-in for the two elements the ring is made of.
function withDocument(t) {
  const created = [];
  const before = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      createElement: () => {
        const el = { attributes: {}, children: [], vars: {} };
        el.style = { setProperty: (name, value) => (el.vars[name] = value) };
        el.setAttribute = (name, value) => (el.attributes[name] = value);
        el.appendChild = (child) => el.children.push(child);
        created.push(el);
        return el;
      },
    },
  });
  t.after(() => {
    if (before) Object.defineProperty(globalThis, "document", before);
    else delete globalThis.document;
  });
  return created;
}

test("the ring is the size of the pin's disk and carries the numbers to the styles", (t) => {
  withDocument(t);
  const ring = breathRing(0.8, 400);
  const { halfMs, fromScale, toScale, restOpacity, peakOpacity, widthPx } = pinBreathMotion;
  assert.equal(ring.className, "pin-breath");
  assert.equal(ring.attributes["aria-hidden"], "true");
  assert.deepEqual(ring.vars, {
    "--pin-scale": "0.8",
    "--breath-disk": "50px",
    "--breath-color": "#F2B866",
    "--breath-ms": `${halfMs}ms`,
    "--breath-delay": "-400ms",
    "--breath-from": String(fromScale),
    "--breath-to": String(toScale),
    "--breath-rest": String(restOpacity),
    "--breath-peak": String(peakOpacity),
    "--breath-width": `${widthPx}px`,
  });
});

test("on the open pin the ring sits at the disk's middle of the pin's own box", (t) => {
  withDocument(t);
  const frame = breathFrame(1, 0);
  assert.equal(frame.className, "pin-breath-frame");
  // The disk's middle is 33px down a pin 81px tall.
  assert.ok(Math.abs(parseFloat(frame.vars["--breath-middle"]) - (33 / 81) * 100) < 0.001);
  assert.equal(frame.children[0].className, "pin-breath");
});

test("styles alone move the ring, and the open pin's frame moves exactly like its canvas", () => {
  const styles = read("../webapp/src/styles/mapPreviews.css");
  assert.match(styles, /\.pin-breath::before \{[^}]*animation: pin-breath var\(--breath-ms\) ease-in-out var\(--breath-delay\) infinite alternate;/);
  assert.match(styles, /@keyframes pin-breath \{\s+from \{ transform: scale\(var\(--breath-from\)\); opacity: var\(--breath-rest\); \}\s+to \{ transform: scale\(var\(--breath-to\)\); opacity: var\(--breath-peak\); \}/);
  assert.match(styles, /\.pin-breath\.is-covered,\s+\.pin-breath\.is-moving \{ display: none; \}/);
  assert.match(styles, /\.spot-open-pin\.is-open canvas,\s+\.spot-open-pin\.is-open \.pin-breath-frame \{\s+transform: scale\(1\.3\);/);
  assert.match(styles, /\.spot-open-pin\.is-swiping canvas,\s+\.spot-open-pin\.is-swiping \.pin-breath-frame \{/);
  assert.match(styles, /\.spot-open-pin \.pin-breath-frame \{[^}]*transform-origin: 50% 90\.1%;/);
});

test("the rings are made for the pins of the level, not with reduced motion, and hidden under an open pin", () => {
  const hook = read("../webapp/src/features/map/useMeetupBreath.ts");
  assert.match(hook, /if \(!map \|\| !enabled \|\| prefersReducedMotion\(\)\) return;/);
  assert.match(hook, /offset: \[shiftX, shiftY - SPOT_PIN\.MIDDLE \* pinScale\]/);
  assert.match(hook, /const clock = usePinClock\(pins\);/);
  assert.match(hook, /classList\.toggle\("is-moving", latest\.current\.transit\.has\(ring\.id\)\)/);
  const marker = read("../webapp/src/features/map/useOpenSpotMarker.ts");
  assert.match(marker, /querySelectorAll<HTMLElement>\("\.spot-note, \.pin-breath\[data-spot-id\]"\)/);
  assert.match(marker, /if \(isEventRunning\(target\.spot, now\) && !prefersReducedMotion\(\)\) element\.appendChild\(breathFrame\(pinScale, now\)\);/);
  assert.match(read("../webapp/src/features/map/MapLayerSection.tsx"), /useMeetupBreath\(mapInstance, \{\s+enabled: markersEnabled,\s+onPlaced: refreshCovered,\s+pins: layout\.pins,/);
});

test("the guidelines name the one looping motion that is not loading, with its numbers", () => {
  const guidelines = read("../docs/UI_GUIDELINES.md");
  const { halfMs, fromScale, toScale, restOpacity, peakOpacity, widthPx, maxPins } = pinBreathMotion;
  assert.ok(guidelines.includes("Looping motion is allowed only for loading indicators, with one exception:"));
  assert.ok(guidelines.includes(`A ${widthPx}px ring in the meetup colour`));
  assert.ok(guidelines.includes(`swells from ${Math.round(fromScale * 100)}% to ${Math.round(toScale * 100)}% of the disk`));
  assert.ok(guidelines.includes(`${halfMs / 1000}s each way, between ${Math.round(restOpacity * 100)}% and ${Math.round(peakOpacity * 100)}% opacity`));
  assert.ok(guidelines.includes(`at most ${maxPins} pins at once`));
});
