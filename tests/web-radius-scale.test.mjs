import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const STYLES = new URL("../webapp/src/styles/", import.meta.url);
const ALLOWED = /^(0|50%|var\(--bs-radius-(sm|md|lg|sheet|pill)\))$/;

test("every web corner radius comes from the scale in docs/UI_GUIDELINES.md", () => {
  const offScale = [];
  for (const file of readdirSync(STYLES).filter((name) => name.endsWith(".css"))) {
    const css = readFileSync(new URL(file, STYLES), "utf8");
    for (const [, value] of css.matchAll(/border(?:-[a-z]+)*-radius:\s*([^;}]+)/g)) {
      const corners = value.trim().split(/\s+/);
      if (!corners.every((corner) => ALLOWED.test(corner))) offScale.push(`${file}: ${value.trim()}`);
    }
  }
  assert.deepEqual(offScale, []);
});
