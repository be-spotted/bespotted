import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const viewer = await import("../src/ui/overlays/photoViewerMath.ts");
const box = await import("../src/features/spots/postMediaBox.ts");
const meta = await import("../src/features/map/postDetail/postDetailMeta.ts");
const rules = await import("../src/features/map/replies/replyRowRules.ts");
const { postSharePayload } = await import("../src/features/share/postSharePayload.ts");

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const screen = { width: 390, height: 844 };

test("photo viewer: the first clear move decides what a drag does", () => {
  assert.equal(viewer.dragModeFor(1, 30, 5), "page");
  assert.equal(viewer.dragModeFor(1, 5, 30), "dismiss");
  assert.equal(viewer.dragModeFor(1, 5, -30), "none");
  assert.equal(viewer.dragModeFor(2, 30, 5), "zoom");
});

test("photo viewer: a far or fast swipe turns one page, never past the ends", () => {
  assert.equal(viewer.pageAfterSwipe(0, 3, -50, 0, screen.width), 0);
  assert.equal(viewer.pageAfterSwipe(0, 3, -120, 0, screen.width), 1);
  assert.equal(viewer.pageAfterSwipe(1, 3, 20, 900, screen.width), 0);
  assert.equal(viewer.pageAfterSwipe(2, 3, -200, -900, screen.width), 2);
  assert.equal(viewer.pageDrag(40, 0, 3), 40 * viewer.EDGE_RESISTANCE);
  assert.equal(viewer.pageDrag(-40, 0, 3), -40);
});

test("photo viewer: a drag down closes when far or fast enough", () => {
  assert.equal(viewer.closesOnRelease(80, 100), false);
  assert.equal(viewer.closesOnRelease(viewer.DISMISS_DISTANCE + 1, 0), true);
  assert.equal(viewer.closesOnRelease(20, viewer.DISMISS_SPEED + 1), true);
});

test("photo viewer: zoom stays between 1 and the max and keeps the photo on screen", () => {
  assert.equal(viewer.clampZoom(0.4), 1);
  assert.equal(viewer.clampZoom(9), viewer.MAX_ZOOM);
  const limit = viewer.panLimit(screen, 2);
  assert.deepEqual(limit, { x: 195, y: 422 });
  assert.equal(viewer.clampPan(500, limit.x), 195);
  // A double tap at the left edge zooms that edge in, held inside the edges.
  assert.equal(viewer.doubleTapOffset(0, screen.width, 2.5), 292.5);
  assert.equal(Math.abs(viewer.doubleTapOffset(screen.width / 2, screen.width, 2.5)), 0);
  // The point under the fingers stays put while zooming.
  assert.equal(viewer.zoomAround(100, 0, 1, 2), -100);
  assert.equal(viewer.zoomAround(0, 50, 1, 2), 100);
});

test("photo viewer: only the photo in view and its neighbours stay loaded", () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((page) => viewer.isLoadedPage(page, 2)), [false, true, true, true, false]);
});

test("open post media: boxes are reserved before the photo loads", () => {
  assert.equal(box.detailMediaMaxHeight(844), 506);
  assert.equal(box.detailMediaMaxHeight(1200), box.DETAIL_MEDIA_MAX_HEIGHT);
  // Carousel: one height for the tallest picture, between 16:9 and 4:5.
  assert.equal(box.reservedRatio([{ width: 1000, height: 500 }]), box.CAROUSEL_WIDEST);
  assert.equal(box.reservedRatio([{ width: 400, height: 1000 }, { width: 1000, height: 500 }]), box.CAROUSEL_TALLEST);
  assert.equal(box.reservedRatio([{}]), 1);
  assert.deepEqual(box.carouselBox([{ width: 1000, height: 1000 }], 354, 506), { width: 354, height: 354 });
  assert.deepEqual(box.carouselBox([{ width: 800, height: 1000 }], 354, 400), { width: 354, height: 400 });
  // One photo keeps its shape; a tall one narrows instead of growing past the cap.
  assert.deepEqual(box.singlePhotoBox({ width: 2000, height: 1000 }, 354, 506), { width: 354, height: 177 });
  assert.deepEqual(box.singlePhotoBox({ width: 1000, height: 2000 }, 354, 506), { width: 253, height: 506 });
  assert.deepEqual(box.singlePhotoBox(null, 354, 506), { width: 354, height: Math.round(354 * box.UNKNOWN_RATIO) });
});

test("open post: the detail line wraps between parts, never inside a date", () => {
  const parts = meta.detailMetaParts(
    { createdAt: "x", distanceKm: 0.3, expiresAt: "y", visibility: "followers" },
    {
      timestamp: () => "19 paź, 19:42",
      distance: () => "300 m",
      timeLeft: () => "Wpis zniknie za 2 dni",
      visibility: () => "Obserwujący",
    },
  );
  const text = meta.detailMetaText(parts);
  assert.equal(text, "19 paź, 19:42 · 300 m · Wpis zniknie za 2 dni · Obserwujący");
  assert.equal(text.split(" ").length, 7);
  const publicFar = meta.detailMetaParts(
    { createdAt: "x", distanceKm: Number.NaN, expiresAt: null, visibility: "public" },
    { timestamp: () => "teraz", distance: () => "?", timeLeft: () => null, visibility: () => "" },
  );
  assert.equal(meta.detailMetaText(publicFar), "teraz");
  const endsLater = meta.detailMetaParts(
    { createdAt: "x", distanceKm: 0.3, expiresAt: "y", visibility: "public" },
    { timestamp: () => "teraz", distance: () => "300 m", timeLeft: () => null, visibility: () => "" },
  );
  assert.equal(meta.detailMetaText(endsLater), "teraz · 300 m");
});

test("open post: the more menu holds edit for the author and report for everyone else", () => {
  assert.deepEqual(meta.postMenuKeys({ mine: true }, false, false), ["edit"]);
  assert.deepEqual(meta.postMenuKeys({ mine: false }, false, false), ["report"]);
  assert.deepEqual(meta.postMenuKeys({ mine: false }, true, false), ["report"]);
  assert.deepEqual(meta.postMenuKeys({ mine: false }, false, true), ["edit", "report"]);
});

test("replies: thread places, the author mark and who may edit", () => {
  const items = [{ depth: 0 }, { depth: 1 }, { depth: 1 }, { depth: 0 }];
  assert.deepEqual(items.map((item, at) => rules.threadPlace(item, items[at + 1])), ["parent", "child", "last", "single"]);
  assert.equal(rules.isByPostAuthor({ authorId: "a" }, { authorId: "a" }), true);
  assert.equal(rules.isByPostAuthor({ authorId: "a", isAnonymous: true }, { authorId: "a" }), false);
  assert.equal(rules.isByPostAuthor(null, { authorId: "a" }), false);
  assert.equal(rules.isOwnReply({ authorId: "me" }, "me", false), true);
  assert.equal(rules.isOwnReply({ authorId: "me" }, "me", true), false);
  assert.equal(rules.isOwnReply({ authorId: "" }, "", false), false);
  assert.deepEqual(rules.replyMetaParts({ byPostAuthor: "autor wpisu", time: "5 min", edited: null }), ["autor wpisu", "5 min"]);
});

test("share: the caption and the web link, never the author", () => {
  const payload = postSharePayload({ id: "a b", caption: "Kawa  na\nrynku", authorName: "Ala" }, "pl");
  assert.equal(payload.link, "https://app.be-spotted.org/spots/a%20b");
  assert.equal(payload.message, "Kawa na rynku\nhttps://app.be-spotted.org/spots/a%20b");
  assert.doesNotMatch(payload.message, /Ala/);
  assert.match(postSharePayload({ id: "x", caption: "" }, "en").message, /^See this post on Bespotted\n/);
});

test("native open post: one screen, the web's controls, no native-only extras", () => {
  const slot = source("src/features/map/slots/PostDetailSlot.tsx");
  assert.match(slot, /<Post ctx=\{content\} closing=\{!ctx\.selected\} hidden=\{!shown\} onClosed=\{onClosed\} \/>/);
  const files = [
    "src/features/map/view/SpotDetailSheet.tsx",
    "src/features/map/postDetail/PostDetailHeader.tsx",
    "src/features/map/postDetail/PostDetailBody.tsx",
    "src/features/map/postDetail/PostDetailActions.tsx",
    "src/features/map/replies/InlineRepliesSection.tsx",
    "src/features/map/replies/ReplyRow.tsx",
    "src/features/map/replies/ReplyComposer.tsx",
    "src/features/map/replies/ReplyInput.tsx",
    "src/features/spots/PostMedia.tsx",
    "src/features/spots/PostCarousel.tsx",
    "src/ui/overlays/PhotoViewer.tsx",
  ];
  for (const path of files) {
    const code = source(path);
    assert.doesNotMatch(code, /react-native-paper/, path);
    assert.doesNotMatch(code, /openChat|writePrivately/, path);
  }
  const detail = source("src/features/map/view/SpotDetailSheet.tsx");
  assert.match(detail, /back: \(\) => live\.current\.ctx\.goBack\(\)/);
  assert.match(source("src/features/map/postDetail/PostView.tsx"), /onBack=\{on\.back\}/);
  assert.match(detail, /<PhotoViewer photo=\{viewer\.photo\} onClose=\{viewer\.close\} \/>/);
  assert.match(source("src/ui/index.ts"), /PhotoViewer, usePhotoViewer/);
  // Replies are signed: under an anonymous post the field says under which name.
  assert.match(source("src/features/map/replies/ReplyComposer.tsx"), /replyAs\(ctx\.profileDisplayName\.trim\(\) \|\| ctx\.userName\)/);
  // The feed row and the open post share through the web's payload.
  assert.match(source("src/features/map/spotDetail/useSpotDetail.ts"), /const payload = postSharePayload\(spot, language\);/);
  // The phone card's photo opens the viewer, as on the web; a row's photo opens the post.
  const card = source("src/features/map/view/FeedCard.tsx");
  assert.match(card, /const shown = postViewerPhoto\(item, language\);/);
  assert.match(card, /const photoHandlers = withPressScale\(\{\}, press\.handlers, openPhoto\);/);
  // A double tap on the open post thanks; a photo tap waits it out first.
  const doubleTap = source("src/features/map/postDetail/usePostDoubleTap.ts");
  assert.match(doubleTap, /isSecondTap\(spot\.id, point, accept\)/);
  assert.match(doubleTap, /setTimeout\(\(\) => onOpenPhoto\(index\), DOUBLE_TAP_MS\)/);
  // Back closes the photo viewer alone, as one layer.
  assert.match(source("src/ui/overlays/PhotoViewer.tsx"), /onRequestClose=\{onClose\}/);
});

test("the reply field grows with its text up to 160, then scrolls: no flex basis of 0 under a parent with no height", () => {
  const input = readFileSync(new URL("../src/features/map/replies/ReplyInput.tsx", import.meta.url), "utf8");
  const style = input.slice(input.indexOf("style={["));
  assert.doesNotMatch(style, /flex: 1/);
  assert.match(style, /minHeight: FIELD\.minHeight,\n\s*maxHeight: FIELD\.maxHeight,/);
});
