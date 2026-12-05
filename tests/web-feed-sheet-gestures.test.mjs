import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);
register("./support/location-hook/loader.mjs", import.meta.url);

const frames = [];
globalThis.requestAnimationFrame = (step) => frames.push(step);

const { createRoot } = await import("./support/location-hook/react.mjs");
const web = (path) => new URL(`../webapp/src/features/map/${path}`, import.meta.url).href;
const { useSheetDrag } = await import(web("useFeedDrag.ts"));
const { useFeedSheetDrag } = await import(web("useFeedSheet.ts"));
const source = (path) => readFileSync(new URL(`../webapp/src/features/map/${path}`, import.meta.url), "utf8");

const pointer = (clientY, timeStamp) => ({ button: 0, clientY, timeStamp, pointerId: 1, currentTarget: { setPointerCapture() {} } });
const runFrames = () => {
  while (frames.length) frames.shift()();
};

test("a cancelled sheet drag goes back to its start, not to the cancel point", () => {
  const settled = [];
  const root = createRoot(() =>
    useSheetDrag({ height: 300, min: 100, max: 800, onHeight() {}, onDragging() {}, onSettle: (...args) => settled.push(args) }),
  );
  root.render();
  root.out.onPointerDown(pointer(500, 0));
  root.out.onPointerMove(pointer(300, 16));
  root.out.onPointerCancel(pointer(0, 20));
  assert.deepEqual(settled, [[300, 0]]);
  root.unmount();
});

test("a cancelled feed drag slides back to the stop it left, with no new level", () => {
  const settled = [];
  const levels = [];
  const motion = { grab: () => 200, follow() {}, settle: (at) => settled.push(at), target: () => 200 };
  const root = createRoot(() =>
    useFeedSheetDrag({ motion, stops: { peek: 200, full: 800 }, level: "peek", onLevel: (level) => levels.push(level) }),
  );
  root.render();
  root.out.onPointerDown(pointer(700, 0));
  root.out.onPointerMove(pointer(400, 16));
  root.out.onPointerCancel(pointer(0, 20));
  runFrames();
  assert.deepEqual(settled, [200]);
  assert.deepEqual(levels, []);
  root.unmount();
});

test("a restored sheet scroll stops as soon as the person touches the screen", () => {
  const back = source("controller/backScenes.ts");
  const apply = back.slice(back.indexOf("export function applySheetScroll"));
  assert.match(back, /USER_INPUT = \["touchstart", "wheel", "pointerdown", "keydown"\]/);
  assert.match(apply, /window\.addEventListener\(type, stop/);
  assert.match(apply, /if \(stopped\) return;/);
});

test("the phone list position is read from the list, never from the map state's inert preview", () => {
  const memory = source("controller/useFeedScrollMemory.ts");
  const section = source("FeedSection.tsx");
  assert.match(section, /<div className="feed-content" inert>/);
  assert.match(memory, /LIST_SELECTOR = "\.feed-frame \.feed-content:not\(\[inert\]\)"/);
});
