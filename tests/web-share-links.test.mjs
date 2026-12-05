import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { SHARE_TARGETS, prefersNativeShare, shareTargetUrl, shareText } = await import(
  "../src/features/share/shareLinks.ts"
);

const LINK = "https://app.be-spotted.org/spots/abc-123";

test("shareText keeps a short caption and flattens whitespace", () => {
  assert.equal(shareText("  Kawa\n\nw parku  o 18 ", "fallback"), "Kawa w parku o 18");
  assert.equal(shareText("", "fallback"), "fallback");
  assert.equal(shareText(null, "fallback"), "fallback");
});

test("shareText cuts a long caption at a word with an ellipsis", () => {
  const caption = "słowo ".repeat(40);
  const text = shareText(caption, "fallback", 50);
  assert.ok(Array.from(text).length <= 50, text);
  assert.ok(text.endsWith("słowo…"), text);
});

test("shareText never splits an emoji", () => {
  const text = shareText("😀".repeat(30), "fallback", 10);
  assert.equal(text, `${"😀".repeat(9)}…`);
});

test("each target uses its share URL form with the link encoded", () => {
  const text = "Kawa & ciastko?";
  assert.equal(
    shareTargetUrl("whatsapp", LINK, text, "s"),
    `https://wa.me/?text=${encodeURIComponent(`${text}\n${LINK}`)}`,
  );
  assert.equal(
    shareTargetUrl("telegram", LINK, text, "s"),
    `https://t.me/share/url?url=${encodeURIComponent(LINK)}&text=${encodeURIComponent(text)}`,
  );
  assert.equal(
    shareTargetUrl("x", LINK, text, "s"),
    `https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(LINK)}`,
  );
  assert.equal(
    shareTargetUrl("facebook", LINK, text, "s"),
    `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(LINK)}`,
  );
  assert.equal(
    shareTargetUrl("email", LINK, text, "Wpis na Bespotted"),
    `mailto:?subject=Wpis%20na%20Bespotted&body=${encodeURIComponent(`${text}\n\n${LINK}`)}`,
  );
  for (const target of SHARE_TARGETS) {
    const url = new URL(shareTargetUrl(target, LINK, text, "s"));
    assert.ok(url.protocol === "https:" || url.protocol === "mailto:", target);
    assert.ok(!url.href.includes(" "), target);
  }
});

test("only a phone with a share sheet skips the menu", () => {
  assert.equal(prefersNativeShare(true, true), true);
  assert.equal(prefersNativeShare(true, false), false);
  assert.equal(prefersNativeShare(false, true), false);
});
