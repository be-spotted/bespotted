import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const webSrc = path.join(path.dirname(fileURLToPath(import.meta.url)), "../webapp/src");

test("the phone avatar opens the account menu under itself, a Back layer", () => {
  const read = (file) => readFileSync(path.join(webSrc, file), "utf8");
  const menu = read("features/shell/AccountMenu.tsx");
  // The shared popup menu, not a full-screen sheet over the map.
  assert.match(menu, /<Menu anchor=\{anchor\}/);
  assert.doesNotMatch(menu, /<Sheet\b|<ListRow\b|mdiMessageAlert/);
  const shared = read("ui/Menu.tsx");
  assert.match(shared, /openHistoryLayer\(/);
  // It grows out of its button on the menu spring, and not with reduced motion.
  assert.match(shared, /prefers-reduced-motion: reduce[\s\S]*springEasing\(spring, settleMs\)/);
  assert.match(shared, /transformOrigin: position\.origin/);
  const search = read("features/map/SearchSection.tsx");
  assert.match(search, /<AccountMenu ctx=\{ctx\} anchor=\{menuAnchorRef\}/);
  assert.match(search, /aria-haspopup="menu"/);
  assert.doesNotMatch(read("features/shell/NavRail.tsx"), /mdiMessageAlert/);
  assert.doesNotMatch(read("features/profile/ProfileSheet.tsx"), /ProfileAccountMenu|mdiBellOutline|mdiCogOutline/);
});
