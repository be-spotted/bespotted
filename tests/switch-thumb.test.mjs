import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// webapp/src/styles/controls.css .md-switch: the on thumb sits 2px inside the
// 2px border (top: 2px; left: 2px), the off thumb shares its centre. React
// Native also measures absolute offsets from inside the border.
test("the switch thumb is centred in the track like the web's", () => {
  const source = readFileSync(new URL("../src/ui/controls/Switch.tsx", import.meta.url), "utf8");
  assert.match(source, /top: THUMB\.inset,\n\s*left: THUMB\.inset,/);
  assert.doesNotMatch(source, /THUMB\.inset - TRACK\.border/);
  const css = readFileSync(new URL("../webapp/src/styles/controls.css", import.meta.url), "utf8");
  assert.match(css, /\.md-switch\.on \.md-switch-thumb \{\s*top: 2px;\s*left: 2px;/);
});
