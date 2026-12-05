import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { authShape, signedOutHint } = await import(
  new URL("../webapp/src/features/auth/authShape.ts", import.meta.url).href
);

test("only Clerk's signed-out markers count as a signed-out hint", () => {
  assert.equal(signedOutHint("__client_uat=0; __client_uat_a1s1Dqu8=0"), true);
  assert.equal(signedOutHint("theme=dark; __client_uat=0"), true);
  assert.equal(signedOutHint(""), false);
  assert.equal(signedOutHint("theme=dark"), false);
  assert.equal(signedOutHint("__client_uat=1794771184; __client_uat_a1s1Dqu8=1794771184"), false);
  assert.equal(signedOutHint("__client_uat=0; __client_uat_a1s1Dqu8=1794771184"), false);
  assert.equal(signedOutHint("my__client_uat=0"), false);
  assert.equal(signedOutHint("__client_uat=0; __session=eyJhbGciOi"), false);
  assert.equal(signedOutHint("__client_uat=0; __session_a1s1Dqu8=eyJhbGciOi"), false);
});

const shape = (input) =>
  authShape({ isLoaded: false, isSignedIn: undefined, timedOut: false, hintSignedOut: false, ...input });

test("without a hint the shell waits for Clerk, as before", () => {
  assert.equal(shape({}), "wait");
  assert.equal(shape({ isLoaded: true, isSignedIn: false }), "guest");
  assert.equal(shape({ isLoaded: true, isSignedIn: true }), "member");
  assert.equal(shape({ timedOut: true }), "guest");
});

test("a returning guest gets the guest shell before Clerk answers", () => {
  assert.equal(shape({ hintSignedOut: true }), "guest");
  assert.equal(shape({ hintSignedOut: true, isLoaded: true, isSignedIn: false }), "guest");
});

test("a stale signed-out hint gives way to Clerk's answer", () => {
  assert.equal(shape({ hintSignedOut: true, isLoaded: true, isSignedIn: true }), "member");
});

test("a member's hint never paints the guest shell", () => {
  const memberCookie = "__client_uat=1794771184; __client_uat_a1s1Dqu8=1794771184";
  assert.equal(shape({ hintSignedOut: signedOutHint(memberCookie) }), "wait");
});

test("every stale hint gives way to Clerk once it has loaded", () => {
  const cookies = [
    "__client_uat=0; __client_uat_a1s1Dqu8=0",
    "__client_uat=0",
    "",
    "__client_uat=1794771184",
    "__client_uat=0; __session=eyJhbGciOi",
  ];
  for (const cookie of cookies) {
    for (const timedOut of [false, true]) {
      const hintSignedOut = signedOutHint(cookie);
      assert.equal(shape({ hintSignedOut, timedOut, isLoaded: true, isSignedIn: true }), "member", cookie);
      assert.equal(shape({ hintSignedOut, timedOut, isLoaded: true, isSignedIn: false }), "guest", cookie);
      assert.equal(shape({ hintSignedOut, timedOut, isLoaded: true, isSignedIn: undefined }), "guest", cookie);
      assert.equal(shape({ hintSignedOut, timedOut }), hintSignedOut || timedOut ? "guest" : "wait", cookie);
    }
  }
});
