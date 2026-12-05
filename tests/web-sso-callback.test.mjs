import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { runSsoCallback } = await import(new URL("../webapp/src/features/auth/ssoCallback.ts", import.meta.url).href);
const { clearSignInFailure, readSignInFailure, rememberSignInFailure } = await import(
  new URL("../webapp/src/features/auth/signInAttempt.ts", import.meta.url).href
);

const browser = () => ({ online: true, cookies: true });
const clerkError = (code) => Object.assign(new Error("x"), { errors: [{ code }] });
const quiet = async (work) => {
  const error = console.error;
  console.error = () => {};
  try {
    return await work();
  } finally {
    console.error = error;
  }
};

test("a callback Clerk finishes reports no failure", async () => {
  const seen = [];
  const clerk = { handleRedirectCallback: async (params) => void seen.push(params) };
  assert.equal(await runSsoCallback(clerk, browser), null);
  assert.equal(seen[0].signInUrl, "/sign-in");
  assert.equal(seen[0].signUpUrl, "/sign-in");
});

test("a failed bot check is reported as blocked", async () => {
  const clerk = { handleRedirectCallback: async () => Promise.reject(clerkError("captcha_invalid")) };
  assert.equal(await quiet(() => runSsoCallback(clerk, browser)), "blocked");
});

test("a callback that fails offline is reported as offline", async () => {
  const clerk = { handleRedirectCallback: async () => Promise.reject(new TypeError("Failed to fetch")) };
  assert.equal(await quiet(() => runSsoCallback(clerk, () => ({ online: false, cookies: true }))), "offline");
});

test("Clerk sending the person back to sign-in is a failure, and the page stays put", async () => {
  const clerk = { handleRedirectCallback: async (_params, navigate) => navigate("/sign-in") };
  assert.equal(await runSsoCallback(clerk, browser), "unknown");
});

test("a page without clerk-js is a failure", async () => {
  assert.equal(await runSsoCallback(undefined, browser), "unknown");
});

test("the failure is kept for the next page and only known kinds are read back", () => {
  const stored = new Map();
  globalThis.window = {
    sessionStorage: {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => void stored.set(key, value),
      removeItem: (key) => void stored.delete(key),
    },
  };
  try {
    assert.equal(readSignInFailure(), null);
    rememberSignInFailure("blocked");
    assert.equal(readSignInFailure(), "blocked");
    assert.equal(readSignInFailure(), "blocked");
    clearSignInFailure();
    assert.equal(readSignInFailure(), null);
    stored.set([...stored.keys()][0] ?? "bespotted.auth.failure", "<script>");
    assert.equal(readSignInFailure(), null);
  } finally {
    delete globalThis.window;
  }
});

test("without storage nothing throws", () => {
  globalThis.window = {};
  try {
    rememberSignInFailure("blocked");
    assert.equal(readSignInFailure(), null);
    clearSignInFailure();
  } finally {
    delete globalThis.window;
  }
});
