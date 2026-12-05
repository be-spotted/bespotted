import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { signInErrorCode, signInFailureKind } = await import(
  "../src/features/auth/signInFailure.ts"
);
const { SIGN_IN_PROMPT_COPY } = await import(
  "../src/i18n/signInPromptCopy.ts"
);

const ok = { online: true, cookies: true };
const clerkError = (code, message = "") => Object.assign(new Error(message), { errors: [{ code, message }] });

test("the error code is Clerk's code or the error name, never its text", () => {
  assert.equal(signInErrorCode(clerkError("session_exists", "You're already signed in.")), "session_exists");
  assert.equal(signInErrorCode(Object.assign(new Error("x"), { code: "network_error" })), "network_error");
  assert.equal(signInErrorCode(new TypeError("Failed to fetch")), "TypeError");
  assert.equal(signInErrorCode(clerkError("user jan@example.com")), "unknown");
  assert.equal(signInErrorCode("boom"), "unknown");
  assert.equal(signInErrorCode(null), "unknown");
});

test("failures the person can act on get their own message", () => {
  assert.equal(signInFailureKind(new Error("x"), { online: false, cookies: true }), "offline");
  assert.equal(signInFailureKind(new Error("x"), { online: true, cookies: false }), "cookies");
  assert.equal(signInFailureKind(new TypeError("Failed to fetch"), ok), "blocked");
  assert.equal(signInFailureKind(new TypeError("Load failed"), ok), "blocked");
  assert.equal(signInFailureKind(Object.assign(new Error("x"), { code: "network_error" }), ok), "blocked");
  assert.equal(signInFailureKind(clerkError("captcha_invalid"), ok), "blocked");
  assert.equal(signInFailureKind(Object.assign(new Error("x"), { code: "captcha_unavailable" }), ok), "blocked");
});

test("anything else keeps the generic message", () => {
  assert.equal(signInFailureKind(clerkError("session_exists"), ok), "unknown");
  assert.equal(signInFailureKind(clerkError("form_identifier_not_found"), ok), "unknown");
  assert.equal(signInFailureKind(undefined, ok), "unknown");
});

test("every specific failure has copy in both languages", () => {
  for (const language of ["pl", "en"]) {
    for (const kind of ["offline", "cookies", "blocked"]) {
      assert.ok(SIGN_IN_PROMPT_COPY[language].failures[kind], `${language} ${kind}`);
    }
  }
});
