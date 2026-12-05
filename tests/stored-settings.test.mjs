import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { resolveStoredSettings } = await import("../src/features/map/settings/storedSettings.ts");
const { mapProviderIdForTheme } = await import("../src/features/map/mapTheme.ts");

const KNOWN = ["bespotted-liberty", "bespotted-dark"];

test("no stored settings change nothing", () => {
  assert.deepEqual(resolveStoredSettings(null, KNOWN, false), {});
});

test("broken JSON throws so the caller keeps its defaults", () => {
  assert.throws(() => resolveStoredSettings("{oops", KNOWN, false));
});

test("unknown values are ignored", () => {
  assert.deepEqual(
    resolveStoredSettings(
      JSON.stringify({ mapProviderId: "gone", language: "de", themeMode: "neon" }),
      KNOWN,
      false,
    ),
    {},
  );
});

test("a known provider and language are kept when no theme is stored", () => {
  assert.deepEqual(
    resolveStoredSettings(
      JSON.stringify({ mapProviderId: "bespotted-dark", language: "en" }),
      KNOWN,
      false,
    ),
    { mapProviderId: "bespotted-dark", language: "en" },
  );
});

test("a stored theme decides the map provider", () => {
  const stored = resolveStoredSettings(
    JSON.stringify({ mapProviderId: "bespotted-liberty", themeMode: "oled" }),
    KNOWN,
    false,
  );
  assert.equal(stored.themeMode, "oled");
  assert.equal(stored.mapProviderId, mapProviderIdForTheme("oled", false));
});

test("the official posts choice is kept only as a boolean", () => {
  assert.deepEqual(
    resolveStoredSettings(JSON.stringify({ hideOfficialPosts: true }), KNOWN, false),
    { hideOfficialPosts: true },
  );
  assert.deepEqual(
    resolveStoredSettings(JSON.stringify({ hideOfficialPosts: false }), KNOWN, false),
    { hideOfficialPosts: false },
  );
  assert.deepEqual(
    resolveStoredSettings(JSON.stringify({ hideOfficialPosts: "yes" }), KNOWN, false),
    {},
  );
});

test("the value written while team posts defaulted to hidden does not count as a choice", () => {
  assert.deepEqual(
    resolveStoredSettings(JSON.stringify({ showOfficialPosts: false }), KNOWN, false),
    {},
  );
  assert.deepEqual(
    resolveStoredSettings(JSON.stringify({ showOfficialPosts: true }), KNOWN, false),
    {},
  );
});
