import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("../../tests/support/ts-extension-loader.mjs", import.meta.url);

const { overrideForTileHub, tileHubDraft, tileHubOf } = await import("../src/places/tileHubs.ts");
const { hubDraftErrors, newHubInput } = await import("../src/places/hubRules.ts");

const LIBRARY = { name: "Biblioteka Główna PWr", "name:pl": "Biblioteka Główna PWr", name_en: "PWr Main Library", class: "library" };
const POINT = [17.0598, 51.1092];

const override = (kind, extra = {}) => ({
  id: `${kind}-1`,
  kind,
  name: kind === "rename" ? "BG" : null,
  sourceName: "Biblioteka Główna PWr",
  latitude: 51.1092,
  longitude: 17.0598,
  radiusMeters: null,
  createdAt: "2026-11-16T10:00:00Z",
  updatedAt: "2026-11-16T10:00:00Z",
  ...extra,
});

test("a picked map hub takes the Polish tile name, its point and every name the tile carries", () => {
  const hub = tileHubOf({ ...LIBRARY, "name:pl": "  Biblioteka PWr  " }, POINT);
  assert.equal(hub.name, "Biblioteka PWr");
  assert.equal(hub.latitude, 51.1092);
  assert.equal(hub.longitude, 17.0598);
  assert.deepEqual(hub.aliases.sort(), ["Biblioteka Główna PWr", "Biblioteka PWr", "PWr Main Library"].sort());
  assert.equal(tileHubOf({ name: "Park" }, POINT).name, "Park");
  assert.equal(tileHubOf({ class: "park" }, POINT), null);
  assert.equal(tileHubOf({ name: "   " }, POINT), null);
});

test("a picked map hub opens the hide or rename it already has, the hide first", () => {
  const hub = tileHubOf(LIBRARY, POINT);
  assert.equal(overrideForTileHub(hub, []), null);
  assert.equal(overrideForTileHub(hub, [override("rename")]).id, "rename-1");
  assert.equal(overrideForTileHub(hub, [override("rename"), override("hidden")]).id, "hidden-1");
  const english = override("rename", { id: "rename-en", sourceName: "PWr Main Library" });
  assert.equal(overrideForTileHub(hub, [english]).id, "rename-en");
  const far = override("hidden", { latitude: 51.12 });
  const other = override("hidden", { sourceName: "Ogród Botaniczny" });
  const custom = override("custom", { name: "Kampus", radiusMeters: 400, sourceName: null });
  assert.equal(overrideForTileHub(hub, [far, other, custom]), null);
});

test("a rename or a hide of a picked hub sends the exact tile name and point", () => {
  const hub = tileHubOf(LIBRARY, POINT);
  const rename = { ...tileHubDraft(hub, "rename"), name: "BG" };
  assert.deepEqual(hubDraftErrors(rename), []);
  assert.deepEqual(newHubInput(rename), {
    kind: "rename",
    name: "BG",
    sourceName: "Biblioteka Główna PWr",
    latitude: 51.1092,
    longitude: 17.0598,
    radiusMeters: null,
  });
  const hide = tileHubDraft(hub, "hidden");
  assert.deepEqual(hubDraftErrors(hide), []);
  assert.deepEqual(newHubInput(hide), {
    kind: "hidden",
    name: null,
    sourceName: "Biblioteka Główna PWr",
    latitude: 51.1092,
    longitude: 17.0598,
    radiusMeters: null,
  });
  assert.equal(overrideForTileHub(hub, [{ ...override("hidden"), ...newHubInput(hide) }]).id, "hidden-1");
});
