import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// docs/UI_GUIDELINES.md: a card with no status line gives that line to the
// text, and every card keeps one height.
test("a phone card without a status line shows three lines of text in the same height", () => {
  const css = readFileSync(new URL("../webapp/src/styles/feedCarousel.css", import.meta.url), "utf8");
  assert.match(css, /\.feed-card-body:has\(\.feed-card-status:empty\) \.feed-card-text \{ -webkit-line-clamp: 3; \}/);
  assert.match(css, /\.feed-card \{[^}]*height: 104px;/);
});

// docs/UI_GUIDELINES.md: the card in view lies higher than its neighbours.
test("the card in view rises with the finger and takes a neutral shadow with its mark", () => {
  const css = readFileSync(new URL("../webapp/src/styles/feedCarousel.css", import.meta.url), "utf8");
  const depth = css.match(/@keyframes feed-card-depth \{([\s\S]*?)\n\}/)[1];
  assert.match(depth, /0%, 100% \{ scale: 0\.96; translate: 0 4px; \}/);
  assert.match(depth, /50% \{ scale: 1; translate: 0 0; \}/);
  assert.doesNotMatch(depth, /box-shadow/, "a painted property would take the swipe off the compositor");
  assert.match(css, /\.feed-card\.in-view \{[^}]*box-shadow: var\(--feed-card-raised\);/);
  assert.match(css, /\.feed-card \{[^}]*box-shadow var\(--bs-duration-fast\) var\(--bs-ease\)/);
  const shadow = css.match(/--feed-card-raised: ([^;]+);/)[1];
  assert.match(shadow, /rgba\(0, 0, 0, 0\.\d+\)$/, "black, never the accent");
  // The row leaves 10px under the cards: the 4px step and the shadow fit in it.
  const [, y, blur, spread] = shadow.match(/^0 (\d+)px (\d+)px (-?\d+)px /).map(Number);
  assert.ok(y + blur / 2 + spread <= 6, "the shadow ends inside the row");
  assert.match(css, /\.feed-cards \{[^}]*padding: 0 16px 10px;/);
});
