import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const {
  SIGN_IN_MARKER,
  browserIntentUrl,
  escapeHref,
  escapeSource,
  isAndroid,
  isIos,
  safariUrl,
  withoutSignInMarker,
  signedInReturnUrl,
} = await import(
  "../webapp/src/features/auth/browserEscape.ts"
);

test("browserIntentUrl hands the current https page to the default browser", () => {
  const url = browserIntentUrl("https://app.be-spotted.org/spots/abc%201?src=ig#top");
  assert.equal(
    url,
    "intent://app.be-spotted.org/spots/abc%201?src=ig#Intent;scheme=https;" +
      "S.browser_fallback_url=https%3A%2F%2Fapp.be-spotted.org%2Fspots%2Fabc%25201%3Fsrc%3Dig;end",
  );
  assert.ok(!url.includes("package="));
});

test("browserIntentUrl keeps the root page and no query", () => {
  assert.equal(
    browserIntentUrl("https://app.be-spotted.org/"),
    "intent://app.be-spotted.org/#Intent;scheme=https;" +
      "S.browser_fallback_url=https%3A%2F%2Fapp.be-spotted.org%2F;end",
  );
});

test("isAndroid picks the intent path only on Android", () => {
  assert.equal(isAndroid("Mozilla/5.0 (Linux; Android 13; wv) Instagram 300.0.0"), true);
  assert.equal(isAndroid("Mozilla/5.0 (iPhone) Mobile/15E148 [FBAN/MessengerForiOS]"), false);
});

test("the escaped page keeps where the visit came from", () => {
  assert.equal(escapeSource("plakat_c13", "instagram"), "plakat_c13");
  assert.equal(escapeSource("none", "instagram"), "inapp_instagram");
  assert.equal(
    escapeHref("https://app.be-spotted.org/spots/abc?x=1#top", "inapp_facebook"),
    "https://app.be-spotted.org/spots/abc?x=1&src=inapp_facebook&signin=1#top",
  );
});

test("the escaped page asks for the sign-in prompt once", () => {
  const escaped = escapeHref("https://app.be-spotted.org/spots/abc", "plakat_c13");
  assert.equal(new URL(escaped).searchParams.get(SIGN_IN_MARKER), "1");
  assert.equal(new URL(escaped).searchParams.get("src"), "plakat_c13");
  assert.equal(escapeHref(escaped, "plakat_c13"), escaped);
});

test("withoutSignInMarker drops only the marker", () => {
  assert.equal(
    withoutSignInMarker("https://app.be-spotted.org/spots/abc?x=1&signin=1&src=ig#top"),
    "https://app.be-spotted.org/spots/abc?x=1&src=ig#top",
  );
  assert.equal(withoutSignInMarker("https://app.be-spotted.org/?signin=1"), "https://app.be-spotted.org/");
  assert.equal(withoutSignInMarker("https://app.be-spotted.org/spots/abc?x=1"), null);
  assert.equal(withoutSignInMarker("https://app.be-spotted.org/sign-in"), null);
});

test("safariUrl opens the same https page in Safari", () => {
  const escaped = escapeHref("https://app.be-spotted.org/spots/abc%201#top", "inapp_facebook");
  assert.equal(
    safariUrl(escaped),
    "x-safari-https://app.be-spotted.org/spots/abc%201?src=inapp_facebook&signin=1#top",
  );
});

test("the Safari action is for iPhone and iPad only", () => {
  assert.equal(isIos("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Mobile/15E148 [FBAN/MessengerForiOS]"), true);
  assert.equal(isIos("Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) Mobile/15E148 Instagram 300.0"), true);
  assert.equal(isIos("Mozilla/5.0 (Linux; Android 13; wv) Instagram 300.0.0"), false);
  assert.equal(isIos("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0"), false);
});

test("the intent link carries the marker to the real browser", () => {
  const url = browserIntentUrl(escapeHref("https://app.be-spotted.org/spots/abc", "inapp_facebook"));
  assert.ok(url.startsWith("intent://app.be-spotted.org/spots/abc?src=inapp_facebook&signin=1#Intent;"));
  assert.ok(url.includes(encodeURIComponent("?src=inapp_facebook&signin=1")));
});

test("signedInReturnUrl puts the campaign tag back for the page after Google", () => {
  assert.equal(
    signedInReturnUrl("https://app.be-spotted.org/spots/abc#top", "plakat_c13"),
    "https://app.be-spotted.org/spots/abc?src=plakat_c13#top",
  );
  assert.equal(signedInReturnUrl("https://app.be-spotted.org/?x=1", "none"), "https://app.be-spotted.org/?x=1");
});
