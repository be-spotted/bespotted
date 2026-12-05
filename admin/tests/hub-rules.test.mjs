import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("../../tests/support/ts-extension-loader.mjs", import.meta.url);

const { draftOfHub, emptyHubDraft, hubChange, hubDraftErrors, newHubInput } = await import(
  "../src/places/hubRules.ts"
);
const { METERS_PER_DEGREE_LATITUDE } = await import("@shared/features/map/placeHubs");
const { containingHub } = await import("@shared/features/map/placeTree");

const CENTER = { latitude: 51.1079, longitude: 17.0601 };
const north = (meters) => CENTER.latitude + meters / METERS_PER_DEGREE_LATITUDE;
const circle = (id, radiusMeters, offsetNorth = 0) => ({
  id,
  kind: "custom",
  name: id,
  sourceName: null,
  latitude: north(offsetNorth),
  longitude: CENTER.longitude,
  radiusMeters,
});
const draft = (extra) => ({ ...emptyHubDraft(extra.kind), latitude: "51.1", longitude: "17.0", ...extra });

test("a custom circle needs a name, a point and a whole radius from 30 to 1000 m", () => {
  assert.deepEqual(hubDraftErrors(draft({ kind: "custom", name: "Rynek", radiusMeters: "150" })), []);
  assert.deepEqual(hubDraftErrors(draft({ kind: "custom", name: " ", radiusMeters: "29" })), ["name", "radius"]);
  assert.deepEqual(hubDraftErrors(draft({ kind: "custom", name: "x", radiusMeters: "1001" })), ["radius"]);
  assert.deepEqual(hubDraftErrors(draft({ kind: "custom", name: "x", radiusMeters: "150.5" })), ["radius"]);
  assert.deepEqual(hubDraftErrors(draft({ kind: "custom", name: "x".repeat(81), radiusMeters: "30" })), ["name"]);
  assert.deepEqual(
    hubDraftErrors(draft({ kind: "custom", name: "x", latitude: "91", longitude: "abc", radiusMeters: "1000" })),
    ["latitude", "longitude"],
  );
  assert.deepEqual(hubDraftErrors(draft({ kind: "custom", name: "x", latitude: "51,1", radiusMeters: "30" })), []);
});

test("rename needs a source name and a new name; hidden only a source name", () => {
  assert.deepEqual(hubDraftErrors(draft({ kind: "rename", name: "Nowa", sourceName: "" })), ["sourceName"]);
  assert.deepEqual(hubDraftErrors(draft({ kind: "rename", name: "", sourceName: "Stara" })), ["name"]);
  assert.deepEqual(hubDraftErrors(draft({ kind: "hidden", sourceName: "x".repeat(121) })), ["sourceName"]);
  assert.deepEqual(hubDraftErrors(draft({ kind: "hidden", sourceName: "Hub" })), []);
  // The source name cannot change after creation, so an edit does not check it.
  assert.deepEqual(hubDraftErrors(draft({ id: "h1", kind: "hidden", sourceName: "" })), []);
});

test("requests carry only the fields the backend accepts for the kind", () => {
  assert.deepEqual(newHubInput(draft({ kind: "custom", name: " Rynek ", radiusMeters: "150" })), {
    kind: "custom",
    name: "Rynek",
    sourceName: null,
    latitude: 51.1,
    longitude: 17,
    radiusMeters: 150,
  });
  assert.deepEqual(newHubInput(draft({ kind: "hidden", sourceName: "Hub" })), {
    kind: "hidden",
    name: null,
    sourceName: "Hub",
    latitude: 51.1,
    longitude: 17,
    radiusMeters: null,
  });
  assert.deepEqual(hubChange(draft({ id: "h", kind: "hidden", name: "ignored" })), { latitude: 51.1, longitude: 17 });
  assert.deepEqual(hubChange(draft({ id: "h", kind: "rename", name: "Nowa" })), { name: "Nowa", latitude: 51.1, longitude: 17 });
  assert.deepEqual(hubChange(draft({ id: "h", kind: "custom", name: "A", radiusMeters: "40" })), {
    name: "A",
    latitude: 51.1,
    longitude: 17,
    radiusMeters: 40,
  });
  const hub = { id: "h", kind: "rename", name: "N", sourceName: "S", latitude: 1, longitude: 2, radiusMeters: null };
  assert.deepEqual(draftOfHub(hub), {
    id: "h", kind: "rename", name: "N", sourceName: "S", latitude: "1", longitude: "2", radiusMeters: "",
  });
});

test("the parent is the smallest other custom circle that holds the whole circle", () => {
  const campus = circle("campus", 800);
  const building = circle("building", 300, 200);
  const room = circle("room", 50, 300);
  const outside = circle("outside", 100, 900);
  const renamed = { ...circle("renamed", null), kind: "rename", sourceName: "x" };
  const hubs = [campus, building, room, outside, renamed];
  assert.equal(containingHub(room, hubs)?.id, "building");
  assert.equal(containingHub(building, hubs)?.id, "campus");
  assert.equal(containingHub(campus, hubs), null);
  assert.equal(containingHub(outside, hubs), null);
  assert.equal(containingHub(renamed, hubs), null);
});

test("containment allows 10 m of slack and never makes two circles each other's parent", () => {
  const outer = circle("outer", 100);
  assert.equal(containingHub(circle("edge", 50, 58), [outer])?.id, "outer");
  assert.equal(containingHub(circle("over", 50, 62), [outer]), null);
  const a = circle("a", 100);
  const b = circle("b", 105);
  assert.equal(containingHub(a, [a, b])?.id, "b");
  assert.equal(containingHub(b, [a, b]), null);
  const twinA = circle("twin-a", 100);
  const twinB = circle("twin-b", 100);
  assert.equal(containingHub(twinB, [twinA, twinB])?.id, "twin-a");
  assert.equal(containingHub(twinA, [twinA, twinB]), null);
});
