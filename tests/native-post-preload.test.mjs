import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { clearReplyPrefetch, firstReplyPage, prefetchReplies, REPLY_PREFETCH_PENDING_MS, REPLY_PREFETCH_TTL_MS } = await import("../src/features/spots/replyPrefetch.ts");
const { detailFirstPhotoCopy } = await import("../src/features/spots/postMediaBox.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function fakeApi(answer = async (spotId) => [{ id: `r-${spotId}`, spotId }]) {
  const calls = [];
  return {
    calls,
    spots: {
      replies: (spotId, page, options) => {
        calls.push({ spotId, page, options });
        return answer(spotId);
      },
    },
  };
}

test("a press preloads the first replies once, and the open post takes them", async () => {
  const api = fakeApi();
  prefetchReplies(api, "a", false, 1_000);
  await Promise.resolve();
  prefetchReplies(api, "a", false, 2_000);
  assert.equal(api.calls.length, 1, "a second press soon after asks for nothing");
  assert.deepEqual(api.calls[0].page, { cursor: null, limit: 40 });
  assert.deepEqual(await firstReplyPage(api, "a", false, 3_000), [{ id: "r-a", spotId: "a" }]);
  assert.equal(api.calls.length, 1, "the open post used the preloaded page");
  await firstReplyPage(api, "a", false, 3_500);
  assert.equal(api.calls.length, 2, "it is used once: a later open asks again");
});

test("an old, failed or other account's preload is not used", async () => {
  const api = fakeApi();
  prefetchReplies(api, "old", false, 0);
  await Promise.resolve();
  await firstReplyPage(api, "old", false, REPLY_PREFETCH_TTL_MS + 1);
  assert.equal(api.calls.length, 2);

  prefetchReplies(api, "guest", true, 0);
  await firstReplyPage(api, "guest", false, 10);
  assert.equal(api.calls.length, 4, "a guest's page never stands for a member's");

  const failing = fakeApi(async () => {
    throw new Error("offline");
  });
  prefetchReplies(failing, "x", false, 0);
  await new Promise((resolve) => setTimeout(resolve, 0));
  prefetchReplies(failing, "x", false, 5);
  assert.equal(failing.calls.length, 2, "a failed preload is asked again");

  const hanging = fakeApi(() => new Promise(() => undefined));
  prefetchReplies(hanging, "slow", false, 0);
  void firstReplyPage(hanging, "slow", false, REPLY_PREFETCH_PENDING_MS + 1);
  assert.equal(hanging.calls.length, 2, "a request still out after a while is not waited for");

  const other = fakeApi();
  prefetchReplies(other, "b", false, 0);
  clearReplyPrefetch();
  await firstReplyPage(other, "b", false, 1);
  assert.equal(other.calls.length, 2, "a new account starts with nothing kept");
});

test("the photo preloaded is the copy the open post draws", () => {
  const screen = { width: 393, height: 852, scale: 2.75 };
  const picture = (n) => ({ url: `o${n}`, smallUrl: `s${n}`, thumbUrl: `t${n}`, mediumUrl: `m${n}`, width: 1200, height: 900 });
  assert.equal(detailFirstPhotoCopy({ pictures: [picture(1), picture(2)] }, screen), "m1");
  assert.equal(detailFirstPhotoCopy({ mediaUrl: "o", imageUrl: "o", imageMediumUrl: "m", imageThumbUrl: "t", imageWidth: 1200, imageHeight: 900 }, screen), "m");
  assert.equal(detailFirstPhotoCopy({ mediaUrl: "v.mp4", mediaKind: "video" }, screen), null);
  assert.equal(detailFirstPhotoCopy({}, screen), null);
});

test("presses that open a post preload it; the screen gives its account", () => {
  const row = read("src/features/map/view/FeedSpotItem.tsx");
  assert.equal((row.match(/onPressIn=\{preload\}\n\s+onPressOut=\{cancelPreloadHold\}/g) ?? []).length, 2, "its text and its photo");
  assert.match(row, /onPressIn=\{\(\) => \{\s*pressed\.value = true;\s*preload\(\);\s*\}\}\s*onPressOut=\{\(\) => \{\s*pressed\.value = false;\s*cancelPreloadHold\(\);/, "the row");
  assert.match(row, /const preload = \(\) => preloadOnHold\(item\);/);
  const card = read("src/features/map/view/FeedCard.tsx");
  assert.match(card, /onPressIn: \(\) => \{\s*pressed\.value = 1;\s*preloadOnHold\(item\);/);
  assert.match(card, /onPressOut: \(\) => \{[^}]*\}\);\s*cancelPreloadHold\(\);/);
  assert.match(read("src/features/map/MapScreen.tsx"), /setPostPreloader\(\{ api: session\.api, demo, readOnlyGuest: session\.readOnlyGuest, screen: \{ width: windowWidth, height: windowHeight \} \}\)/);
  const preload = read("src/features/spots/postPreload.ts");
  assert.match(preload, /Image\.loadAsync\(source/, "loadAsync keys the cache like the views do");
  assert.doesNotMatch(preload, /Image\.prefetch/);
  assert.match(preload, /if \(Platform\.OS !== "android"\) return;/, "an iOS sized load keeps only its thumbnail");
  assert.match(preload, /hold = setTimeout\(\(\) => \{/, "a scroll that starts on a post preloads nothing");
  assert.match(preload, /readOnlyGuest !== current\?\.readOnlyGuest\) clearReplyPrefetch\(\);/);
  const replies = read("src/features/spots/useRepliesPagination.ts");
  assert.match(replies, /if \(remote\) prefetchReplies\(api, spot\.id, readOnlyGuest\);/, "the first page goes out while the device's replies are read");
  assert.match(replies, /: await firstReplyPage\(api, spotId, readOnlyGuest\);/);
});
