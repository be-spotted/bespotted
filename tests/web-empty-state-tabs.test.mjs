import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const styles = new URL("../webapp/src/styles/", import.meta.url);
const read = (file) => readFileSync(new URL(file, styles), "utf8");

test("every empty state stacks its action under the text, none is a row", () => {
  for (const file of readdirSync(styles).filter((name) => name.endsWith(".css"))) {
    for (const rule of read(file).match(/[^{}]*empty[^{}]*\{[^}]*\}/g) ?? []) {
      assert.doesNotMatch(rule, /flex-direction: row/, `${file}: ${rule.trim().slice(0, 60)}`);
    }
  }
});

test("the tab focus ring rounds the label only and leaves the current tab's line out", () => {
  const lists = read("lists.css");
  assert.match(lists, /\.tab:focus-visible \.tab-label::before \{[^}]*inset: 10px -10px;/);
  assert.match(lists, /\.tabs\.compact \.tab:focus-visible \.tab-label::before \{ inset: -2px -8px 0; \}/);
});
