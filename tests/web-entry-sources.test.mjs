import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { entrySource, inAppBrowser, landingKind, referrerKind } = await import(
  "../webapp/src/lib/entrySources.ts"
);

const ORIGIN = "https://app.be-spotted.org";

test("entrySource keeps a short campaign tag and nothing else", () => {
  assert.equal(entrySource("?src=Landing"), "landing");
  assert.equal(entrySource("?utm_source=plakat_c13"), "plakat_c13");
  assert.equal(entrySource("?src=landing&utm_source=other"), "landing");
  assert.equal(entrySource(""), "none");
  assert.equal(entrySource("?src=jan@example.com"), "other");
  assert.equal(entrySource(`?src=${"a".repeat(40)}`), "other");
});

test("referrerKind names only the kind of site", () => {
  assert.equal(referrerKind("", ORIGIN), "direct");
  assert.equal(referrerKind(`${ORIGIN}/spots/abc`, ORIGIN), "internal");
  assert.equal(referrerKind("https://l.facebook.com/l.php?u=x", ORIGIN), "facebook");
  assert.equal(referrerKind("https://www.instagram.com/", ORIGIN), "instagram");
  assert.equal(referrerKind("https://www.google.pl/", ORIGIN), "google");
  assert.equal(referrerKind("https://be-spotted.org/", ORIGIN), "website");
  assert.equal(referrerKind("https://notfacebook.com/", ORIGIN), "other");
  assert.equal(referrerKind("not a url", ORIGIN), "other");
});

test("inAppBrowser spots Messenger, Instagram and other web views", () => {
  assert.equal(
    inAppBrowser("Mozilla/5.0 (iPhone) Mobile/15E148 [FBAN/MessengerForiOS;FBAV/450.0]"),
    "facebook",
  );
  assert.equal(inAppBrowser("Mozilla/5.0 (Linux; Android 13) Instagram 300.0.0"), "instagram");
  assert.equal(inAppBrowser("Mozilla/5.0 (Linux; Android 13; wv) Chrome/120"), "webview");
  assert.equal(inAppBrowser("Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile"), "none");
});

test("landingKind tells a shared post from the home page", () => {
  assert.equal(landingKind("/spots/abc-123"), "spot_link");
  assert.equal(landingKind("/"), "home");
  assert.equal(landingKind("/sign-in"), "other");
});
