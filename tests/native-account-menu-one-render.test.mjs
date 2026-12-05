import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the account menu opens in one render, in the app's own window", () => {
  const menu = read("src/ui/overlays/Menu.tsx");
  const windowMenu = menu.slice(menu.indexOf("export function WindowMenu"), menu.indexOf("// The \"more\" button"));
  assert.match(windowMenu, /if \(open \|\| !boxRef\.current\) boxRef\.current = boxOfView\(anchor\.current, 0\) \?\? boxRef\.current;/);
  assert.doesNotMatch(windowMenu, /AnchoredModal|onLayout|setSize|measureInWindow/);
  assert.match(windowMenu, /top: box\.bottom \+ MENU_GAP, right: window\.width - box\.right, transformOrigin: "100% 0%"/);
  assert.match(windowMenu, /usePopGrow\(open && !!box, \{ x: -width \/ 2, y: -\(height \/ 2 \+ MENU_GAP\) \}\)/);
  assert.match(read("src/features/map/view/AccountMenu.tsx"), /<WindowMenu\s+anchor=\{anchor\}\s+open=\{open\}/);
});

test("the avatar closes the open menu: it lies over the menu's backdrop", () => {
  assert.match(read("src/features/map/view/ShellTopBar.tsx"), /else accountMenu\.set\(!accountMenuOpen\);/);
});
