import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const {
  googleLoginErrorMessage,
  isGoogleLoginCancellation,
} = await import("../src/features/auth/googleError.ts");

test("Google configuration failures are converted to safe user copy", () => {
  const message = googleLoginErrorMessage(
    { nativeErrorMessage: "UNREGISTERED_ON_API_CONSOLE" },
    "pl",
  );

  assert.equal(
    message,
    "Logowanie Google jest chwilowo niedostępne. Spróbuj ponownie później.",
  );
  assert.equal(message.includes("SHA-1"), false);
});

test("unknown Google failures use a retry message", () => {
  assert.equal(
    googleLoginErrorMessage(new Error("network failed"), "pl"),
    "Nie udało się zalogować przez Google. Spróbuj ponownie.",
  );
});

test("Google login errors follow the app language", () => {
  assert.equal(
    googleLoginErrorMessage(new Error("network failed"), "en"),
    "Could not sign in with Google. Try again.",
  );
  assert.equal(
    googleLoginErrorMessage({ code: "UNREGISTERED_ON_API_CONSOLE" }, "en"),
    "Google sign-in is temporarily unavailable. Try again later.",
  );
});

test("only Clerk's explicit cancellation code is ignored", () => {
  assert.equal(isGoogleLoginCancellation({ code: "SIGN_IN_CANCELLED" }), true);
  assert.equal(isGoogleLoginCancellation({ code: "-5" }), false);
  assert.equal(isGoogleLoginCancellation({ code: "GOOGLE_SIGN_IN_ERROR" }), false);
});
