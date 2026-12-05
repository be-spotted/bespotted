import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { windowAt, windowShifts, pullReach, pullGoesBack, backMsAfter } = await import("../src/ui/motion/sheetGrowMath.ts");
const origin = await import("../src/ui/motion/tapOrigin.ts");
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const W = 390;
const H = 844;
const card = { left: 16, top: 640, right: 350, bottom: 744, radius: 16 };

test("a screen grows from the control's box to the whole screen", () => {
  assert.deepEqual(windowAt(card, W, H, 0), { x: 16, y: 640, w: 334, h: 104, r: 16 });
  assert.deepEqual(windowAt(card, W, H, 1), { x: 0, y: 0, w: W, h: H, r: 0 });
  const half = windowAt(card, W, H, 0.5);
  assert.equal(half.y, 320);
  assert.equal(half.r, 8);
});

test("the four nested clips overlap in the window and put the content under its top", () => {
  for (const share of [0, 0.3, 1]) {
    const win = windowAt(card, W, H, share);
    const s = windowShifts(win, W, H);
    const at = (...parts) => parts.reduce((sum, part) => ({ x: sum.x + part.x, y: sum.y + part.y }), { x: 0, y: 0 });
    const topRight = at(s.topLeft, s.topRight);
    const bottomLeft = at(s.topLeft, s.topRight, s.bottomLeft);
    const bottomRight = at(s.topLeft, s.topRight, s.bottomLeft, s.bottomRight);
    const content = at(s.topLeft, s.topRight, s.bottomLeft, s.bottomRight, s.content);
    assert.deepEqual(s.topLeft, { x: win.x, y: win.y }, "top left corner");
    assert.ok(Math.abs(topRight.x + W - (win.x + win.w)) < 1e-9 && Math.abs(topRight.y - win.y) < 1e-9, "top right corner");
    assert.ok(Math.abs(bottomLeft.x - win.x) < 1e-9 && Math.abs(bottomLeft.y + H - (win.y + win.h)) < 1e-9, "bottom left corner");
    assert.ok(Math.abs(bottomRight.x + W - (win.x + win.w)) < 1e-9 && Math.abs(bottomRight.y + H - (win.y + win.h)) < 1e-9, "bottom right corner");
    assert.ok(Math.abs(content.x) < 1e-9 && Math.abs(content.y - win.y) < 1e-9, "content");
  }
});

test("a pull goes back when far or fast enough, else the screen comes back whole", () => {
  assert.equal(pullReach(card, H), 640);
  assert.equal(pullReach({ ...card, top: 40 }, H), 160);
  assert.equal(pullReach(null, H), H);
  assert.equal(pullGoesBack(141, 0, 640), true);
  assert.equal(pullGoesBack(100, 0, 640), false);
  assert.equal(pullGoesBack(100, 300, 640), true);
  assert.equal(pullGoesBack(63, 0, 160), false);
  assert.equal(pullGoesBack(65, 0, 160), true);
  assert.equal(backMsAfter(0), 240);
  assert.equal(backMsAfter(0.9), 140);
});

test("a tap is claimed once within a second, and Back leaves no origin", () => {
  origin.markOrigin(card, null, 1000);
  assert.equal(origin.tapPending(1500), true);
  assert.deepEqual(origin.takeOrigin(1500)?.box, card);
  assert.equal(origin.takeOrigin(1500), null);
  origin.markOrigin(card, null, 2000);
  assert.equal(origin.takeOrigin(3100), null, "too late");
  origin.markOrigin(card, null, 4000);
  origin.markGoingBack(4100);
  assert.equal(origin.goingBack(4400), true);
  assert.equal(origin.takeOrigin(4400), null);
  assert.equal(origin.goingBack(4600), false);
  const gone = { box: card, live: () => null };
  assert.deepEqual(origin.liveBox(gone), card);
});

test("the post grows from its card or row, follows a pull and shrinks while it stays mounted", () => {
  const sheet = source("src/ui/overlays/Sheet.tsx");
  assert.match(sheet, /const grow = useSheetGrow\(\{ closing, onClosed \}\);/);
  assert.match(sheet, /pointerEvents=\{closing \? "none" : "auto"\}/);
  const grow = source("src/ui/overlays/useSheetGrow.ts");
  assert.match(grow, /if \(reduced \|\| goingBack\(\)\) return \{ origin: null, still: true, lead: null, again: false \};/);
  assert.match(grow, /if \(!tapPending\(\)\) markGoingBack\(\);/);
  assert.match(grow, /grow\.box\.value = liveBox\(from\);/);
  assert.match(grow, /withDelay\(ms - sheetGrowMotion\.fadeMs/);
  const pull = source("src/ui/overlays/useSheetPull.ts");
  assert.match(pull, /\.manualActivation\(true\)/);
  assert.match(pull, /scrollTop\.value > 0/);
  assert.match(pull, /\.enabled\(!reduced && !closing\)/);
  const post = source("src/features/map/view/SpotDetailSheet.tsx");
  assert.match(post, /useSheetPull\(\{ grow, scrollTop, closing, onBack: ctx\.goBack \}\)/);
  assert.ok(post.indexOf("</GestureDetector>") < post.indexOf("<ReplyComposer"), "the reply field keeps its touches");
  assert.match(source("src/features/map/view/FeedCard.tsx"), /growPostFrom\(cardRef, radius\.lg\);\s*onOpen\(item\);/);
  assert.match(source("src/features/map/view/FeedSpotItem.tsx"), /growPostFrom\(rowRef, 0\);\s*ctx\.openSpotDetail\(item\);/);
  assert.match(source("src/ui/overlays/Menu.tsx"), /markRoundViewOrigin\(anchor\);\s*onClose\(\);/);
});

test("the open post shows the card's small copy until its own photo arrives", () => {
  assert.match(source("src/features/map/view/FeedPicture.tsx"), /placeholder=\{small && small !== uri \? cachedMediaSource\(small\) : undefined\}/);
  assert.match(source("src/features/spots/PostMedia.tsx"), /label=\{alt\} preview \/>/);
  assert.match(source("src/features/spots/PostCarousel.tsx"), /const preview = at === 0 \? mediaUrlFor\(picture\.thumb\) : null;/);
});
