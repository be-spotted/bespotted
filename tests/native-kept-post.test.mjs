import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the open post is made once and kept hidden, not unmounted", () => {
  const slot = read("src/features/map/slots/PostDetailSlot.tsx");
  assert.match(slot, /style=\{\[StyleSheet\.absoluteFill, !shown && styles\.hidden\]\}/);
  assert.match(slot, /hidden: \{ display: "none" \}/);
  // Activity would unmount the effects and Reanimated would drop the grow's styles.
  assert.doesNotMatch(slot, /<Activity/);
  assert.match(slot, /const Post = React\.memo\(SpotDetailSheet\);/, "a hidden post with the same props is not rendered again");
  assert.match(slot, /mediaKind: null, mediaUrl: null, imageUrl: null/, "the warm post loads no media");
  assert.doesNotMatch(slot, /return null;\s*\n\s*return <SpotDetailSheet/);
});

test("nothing of one post stays for the next", () => {
  const sheet = read("src/features/map/view/SpotDetailSheet.tsx");
  assert.match(sheet, /if \(!hidden\) return;\s+scroller\.current\?\.scrollTo\(\{ y: 0, animated: false \}\);\s+scrollTop\.value = 0;/);
  assert.match(sheet, /if \(!closing\) return;\s+viewer\.close\(\);\s+doubleTap\.clearBurst\(\);/);
  assert.match(read("src/features/map/postDetail/PostView.tsx"), /export const PostHead = React\.memo/);
  assert.match(sheet, /paused=\{closing\}/, "a closed post's video stops");
  assert.match(read("src/features/spots/PostMedia.tsx"), /paused=\{paused\}/);
});

test("a kept screen grows again each time it opens", () => {
  const grow = read("src/ui/overlays/useSheetGrow.ts");
  assert.match(grow, /if \(!closing && !wasOpen\.current\) \{/);
  assert.match(grow, /before && !closed\.current \? openingAgain\(reduced, before\) : firstOpening\(reduced\)/);
  assert.match(grow, /useLayoutEffect\(\(\) => \{\s+if \(!current\) return;/);
});

test("a post and its replies open in one render", () => {
  const replies = read("src/features/map/replies/useReplies.ts");
  assert.match(replies, /openSpotDetail\(spot\);\s+void openReplies\(spot\);/);
  assert.match(replies, /openSpotDetail: openPost,/);
  assert.match(read("src/features/map/replies/InlineRepliesSection.tsx"), /shape="reply" rows=\{3\} late \/>/);
});
