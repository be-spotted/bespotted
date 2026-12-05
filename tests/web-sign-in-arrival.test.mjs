import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

// Through a URL, so the root typecheck does not follow it into the web app's aliases.
const { takeSignInArrival } = await import(
  new URL("../webapp/src/features/auth/signInArrival.ts", import.meta.url).href
);

function arrive(href) {
  const replaced = [];
  const location = new URL(href);
  const history = {
    state: { depth: 2 },
    replaceState: (state, _title, next) => {
      replaced.push({ state, next });
      location.href = next;
    },
  };
  return { opens: takeSignInArrival({ location, history }), replaced, address: location.href, location, history };
}

test("the marker opens the sign-in prompt and leaves the address", () => {
  const { opens, replaced, address } = arrive("https://app.be-spotted.org/spots/abc?signin=1#top");
  assert.equal(opens, true);
  assert.deepEqual(replaced, [{ state: { depth: 2 }, next: "https://app.be-spotted.org/spots/abc#top" }]);
  assert.equal(address, "https://app.be-spotted.org/spots/abc#top");
});

test("a reload of the cleaned address does not reopen the prompt", () => {
  const first = arrive("https://app.be-spotted.org/spots/abc?src=inapp_facebook&signin=1");
  assert.equal(first.opens, true);
  assert.equal(takeSignInArrival(first), false);
  assert.equal(first.replaced.length, 1);
  assert.equal(first.location.href, "https://app.be-spotted.org/spots/abc?src=inapp_facebook");
});

test("a blocked address change still opens the prompt", () => {
  const location = new URL("https://app.be-spotted.org/?signin=1");
  const history = {
    state: null,
    replaceState: () => {
      throw new Error("blocked");
    },
  };
  assert.equal(takeSignInArrival({ location, history }), true);
});

test("a plain address opens nothing", () => {
  const { opens, replaced } = arrive("https://app.be-spotted.org/spots/abc?x=1");
  assert.equal(opens, false);
  assert.deepEqual(replaced, []);
});

test("the sign-in path still opens the prompt", () => {
  const { opens, replaced } = arrive("https://app.be-spotted.org/sign-in");
  assert.equal(opens, true);
  assert.deepEqual(replaced, []);
});

test("a guest is not asked about analytics on arrival", () => {
  const prompt = readFileSync(
    new URL("../webapp/src/features/onboarding/AnalyticsConsentPrompt.tsx", import.meta.url),
    "utf8",
  );
  assert.match(prompt, /!blocked &&\s+analytics\.consentLoaded &&\s+legalAccepted &&\s+!analytics\.consentDecided;/);
  const gate = readFileSync(new URL("../src/lib/useAccountLegalSync.ts", import.meta.url), "utf8");
  assert.match(gate, /if \(readOnlyGuest \|\| !currentUserId\) \{\s+setLegalAcceptedAt\(null\);/);
});

test("the manifest offers a maskable icon that exists", () => {
  const manifest = JSON.parse(
    readFileSync(new URL("../webapp/public/manifest.webmanifest", import.meta.url), "utf8"),
  );
  const maskable = manifest.icons.filter((icon) => icon.purpose === "maskable");
  assert.equal(maskable.length, 1);
  assert.equal(maskable[0].sizes, "512x512");
  const png = readFileSync(new URL(`../webapp/public${maskable[0].src}`, import.meta.url));
  assert.equal(png.readUInt32BE(16), 512);
  assert.equal(png.readUInt32BE(20), 512);
  assert.ok(manifest.icons.some((icon) => icon.purpose === "any"));
});
