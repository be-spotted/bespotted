import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = (file) => readFileSync(new URL(`../webapp/src/styles/${file}`, import.meta.url), "utf8");
const rule = (source, selector) => {
  const start = source.indexOf(`${selector} {`);
  assert.notEqual(start, -1, `${selector} exists`);
  return source.slice(start, source.indexOf("}", start));
};

test("the phone toast sits at the bottom, over the card row, never at the top of the map", () => {
  const host = rule(css("layout.css"), ".toast-host");
  assert.match(host, /bottom: calc\(var\(--toast-cards, 0px\) \+ 12px\)/);
  assert.doesNotMatch(host, /top:/);
  const toast = rule(css("layout.css"), ".toast");
  assert.match(toast, /border: 1px solid var\(--bs-border-strong\)/, "a clear edge over text");
});

test("the phone list has a fade under the Mapa pill and room after its last row", () => {
  const fade = rule(css("feed.css"), ".feed-frame:not(.docked):not(.map-state) .feed-sheet::after");
  assert.match(fade, /linear-gradient\(to bottom, transparent, var\(--surface\)/);
  assert.match(fade, /pointer-events: none/);
  assert.match(rule(css("spots.css"), ".feed-frame:not(.docked) .feed-list-footer"), /padding-bottom: calc\(120px/);
});

test("every heart has the author's slot width, so reply sits at one offset", () => {
  assert.match(css("posts.css"), /\.post-action\.tone-like:not\(\.own-thanks\) \{[^}]*width: calc\(var\(--bs-target-min\) \+ 4ch\)/);
});

test("one empty state: left aligned at the content inset", () => {
  const empty = rule(css("lists.css"), ".empty-state");
  assert.match(empty, /align-items: flex-start/);
  assert.match(empty, /text-align: left/);
  assert.doesNotMatch(css("spotDetail.css"), /\.empty-state-title/, "no screen restyles the empty state");
});

test("a feed row's focus rings the whole row, not its text block", () => {
  const posts = css("posts.css");
  assert.match(posts, /\.post-open:focus-visible \{ outline: none; \}/);
  assert.match(rule(posts, ".post-row:has(.post-open:focus-visible)"), /outline: 2px solid var\(--bs-focus\)/);
});
