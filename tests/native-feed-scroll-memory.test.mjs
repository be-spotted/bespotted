import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { createScrollMemory, feedListKey } = await import("../src/features/map/feed/feedScrollMemory.ts");
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const nearby = feedListKey({ activeHubId: "nearby", feedFollowingOnly: false, activeFeedArea: null });
const sport = feedListKey({ activeHubId: "topic:sport", feedFollowingOnly: false, activeFeedArea: null });

test("a list is one feed in one area", () => {
  assert.notEqual(nearby, sport);
  assert.notEqual(nearby, feedListKey({ activeHubId: "nearby", feedFollowingOnly: true, activeFeedArea: null }));
  assert.notEqual(nearby, feedListKey({ activeHubId: "nearby", feedFollowingOnly: false, activeFeedArea: { center: [17, 51], radiusKm: 2 } }));
});

test("a #tag feed opens at the top and Back returns the list to where it was (device test F09)", () => {
  const memory = createScrollMemory();
  assert.equal(memory.switchList(nearby, 1840, sport), 0);
  assert.equal(memory.switchList(sport, 300, nearby), 1840);
  assert.equal(memory.switchList(nearby, 0, sport), 300);
});

test("a chip starts its list at the top even if it was seen before", () => {
  const memory = createScrollMemory();
  memory.switchList(nearby, 900, sport);
  memory.restartNext();
  assert.equal(memory.switchList(sport, 120, nearby), 0);
  assert.equal(memory.switchList(nearby, 0, sport), 120);
});

test("the main list keeps a scroll memory and a chip restarts it", () => {
  const section = read("src/features/map/view/FeedSection.tsx");
  assert.match(section, /const listKey = feedListKey\(rows\.listCtx\);\s+const listScroll = useFeedScrollMemory\(listRef, listKey\);/);
  assert.match(section, /listScroll\.restartNext\(\);/);
  assert.match(section, /scroll=\{listScroll\.scroll\}/);
  const list = read("src/features/map/view/FeedList.tsx");
  assert.match(list, /onContentSizeChange=\{scroll\?\.onContentSizeChange\}/);
  assert.match(list, /onMomentumScrollEnd=\{onScrollEnd\}/);
});
