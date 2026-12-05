import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("a card or a row starts its post's grow on the tap, before React renders the post", () => {
  const helper = read("src/features/map/postDetail/growPostFrom.ts");
  assert.match(helper, /markOrigin\(box, \(\) => boxOfView\(view\.current, radius\)\);/);
  assert.match(helper, /startGrowLead\(box, \(\) => \{\s+postCover\.value = 0;\s+\}\)/);
  assert.match(read("src/features/map/view/FeedCard.tsx"), /growPostFrom\(cardRef, radius\.lg\);\s*onOpen\(item\);/);
  assert.match(read("src/features/map/view/FeedSpotItem.tsx"), /growPostFrom\(rowRef, 0\);\s*ctx\.openSpotDetail\(item\);/);
  const lead = read("src/ui/motion/growLead.ts");
  assert.match(lead, /lead\.share\.value = withTiming\(1, \{ duration: sheetGrowMotion\.ms, easing: bsEasing \}\);/);
  assert.match(lead, /lead\.plate\.value = withTiming\(1, \{ duration: sheetGrowMotion\.fadeMs, easing: Easing\.linear \}\);/);
  assert.match(lead, /if \(!enabled\) return false;/);
  assert.match(lead, /\}, sheetGrowMotion\.claimMs\);/);
});

test("the post takes the running grow over and fades in over the plate", () => {
  const grow = read("src/ui/overlays/useSheetGrow.ts");
  assert.match(grow, /lead: tapped \? claimGrowLead\(\) : null/);
  assert.match(grow, /const box = current\?\.lead\?\.box \?\? ownBox;\s+const share = current\?\.lead\?\.share \?\? ownShare;/);
  assert.match(grow, /lead\.plate\.value = withDelay\(sheetGrowMotion\.fadeMs, withTiming\(0, \{ duration: 0 \}\)\);/);
  assert.match(grow, /if \(tapLead\) tapLead\.plate\.value = 0;/);
  const host = read("src/features/map/view/PortalHost.tsx");
  assert.ok(host.indexOf("<GrowLeadPlates />") < host.indexOf("<PostDetailSlot"), "the plate lies under the post");
  const plates = read("src/ui/overlays/GrowLeadPlates.tsx");
  assert.match(plates, /setGrowLeadEnabled\(!reduced\)/);
  assert.match(plates, /<SheetWindow grow=\{grow\} background=\{background\} \/>/);
  // Before its box arrives a plate would cover the whole screen.
  assert.match(plates, /lead\.box\.value \? lead\.plate\.value : 0/);
  assert.match(read("src/features/map/view/TopBar.tsx"), /opacity: postCover\.value \? 0 : 1/);
});
