import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("../../tests/support/ts-extension-loader.mjs", import.meta.url);

const { fallbackNext, filterSpots, fromPublicSpot, mergeBrowsePages, missingRoute } = await import("../src/direct/browse/browseModel.ts");
const { ApiRequestError } = await import("@shared/lib/api/ApiRequestError");
const { draftShape, placesBounds } = await import("../src/places/map/mapBounds.ts");
const { orderPlaces } = await import("../src/places/placeOrder.ts");
const { emptyHubDraft } = await import("../src/places/hubRules.ts");
const { METERS_PER_DEGREE_LATITUDE } = await import("@shared/features/map/placeHubs");

const publicSpot = (id, extra = {}) => ({
  id,
  latitude: 51.1,
  longitude: 17.03,
  caption: "",
  topics: "",
  isMeetup: false,
  authorId: "u1",
  authorName: "Ola",
  createdAt: `2026-11-1${id.length}T10:00:00Z`,
  ...extra,
});
const spot = (id, extra = {}) => ({ ...fromPublicSpot(publicSpot(id)), ...extra });

test("a post from the signed-in list takes the operator list's shape", () => {
  const converted = fromPublicSpot(publicSpot("a", { caption: "Hej", repliesCount: 2, likesCount: 5, imageUrl: "/uploads/a.jpg" }));
  assert.equal(converted.content, "Hej");
  assert.equal(converted.replyCount, 2);
  assert.equal(converted.likeCount, 5);
  assert.equal(converted.mediaUrl, "/uploads/a.jpg");
  assert.equal(converted.hidden, null);
  assert.equal(converted.isAnonymous, false);
});

test("the fallback pages by the last post's time and id, and stops on a short page", () => {
  const full = Array.from({ length: 30 }, (_, index) => spot(`s${index}`));
  assert.deepEqual(fallbackNext(full), { source: "fallback", before: full[29].createdAt, id: "s29" });
  assert.equal(fallbackNext(full.slice(0, 5)), null);
});

test("pages merge without repeating a post", () => {
  const merged = mergeBrowsePages([
    { source: "admin", items: [spot("a"), spot("b")], next: null },
    { source: "admin", items: [spot("b"), spot("c")], next: null },
  ]);
  assert.deepEqual(merged.map((item) => item.id), ["a", "b", "c"]);
});

test("the text filter ignores case and Polish marks, and never matches an anonymous author", () => {
  const items = [
    spot("a", { content: "Kawa na Placu Grunwaldzkim" }),
    spot("b", { content: "Zgubiony klucz", authorName: "Łukasz" }),
    spot("c", { content: "Coś", isAnonymous: true, authorName: "Łukasz" }),
  ];
  assert.deepEqual(filterSpots(items, "grunwaldzkim").map((item) => item.id), ["a"]);
  assert.deepEqual(filterSpots(items, "lukasz").map((item) => item.id), ["b"]);
  assert.equal(filterSpots(items, "  ").length, 3);
});

test("a draft draws only once its point is a coordinate", () => {
  const draft = emptyHubDraft("custom");
  assert.equal(draftShape(draft), null);
  assert.deepEqual(draftShape({ ...draft, latitude: "51,1", longitude: "17.03" }), { latitude: 51.1, longitude: 17.03, radiusMeters: 150 });
  assert.equal(draftShape({ ...emptyHubDraft("rename"), latitude: "51.1", longitude: "17" }).radiusMeters, null);
  assert.equal(draftShape({ ...draft, latitude: "95", longitude: "17" }), null);
});

test("the map fits every place, circles by their edge", () => {
  assert.equal(placesBounds([]), null);
  const [[west, south], [east, north]] = placesBounds([
    { latitude: 51.1, longitude: 17.0, radiusMeters: 100 },
    { latitude: 51.2, longitude: 17.1, radiusMeters: null },
  ]);
  assert.ok(Math.abs(south - (51.1 - 100 / METERS_PER_DEGREE_LATITUDE)) < 1e-9);
  assert.equal(north, 51.2);
  assert.equal(east, 17.1);
  assert.ok(west < 17.0);
});

test("the list nests circles under their parent and puts map hubs last", () => {
  const north = (meters) => 51.1 + meters / METERS_PER_DEGREE_LATITUDE;
  const hub = (id, kind, extra) => ({ id, kind, name: id, sourceName: null, latitude: 51.1, longitude: 17.0, radiusMeters: null, ...extra });
  const rows = orderPlaces([
    hub("Hidden", "hidden", { name: null, sourceName: "Old" }),
    hub("Kampus", "custom", { radiusMeters: 800 }),
    hub("Budynek", "custom", { radiusMeters: 60, latitude: north(200) }),
    hub("Rynek", "custom", { radiusMeters: 300, latitude: north(5000) }),
    hub("Renamed", "rename", { sourceName: "Plac" }),
  ]);
  assert.deepEqual(rows.map((row) => [row.hub.id, row.depth]), [
    ["Kampus", 0],
    ["Budynek", 1],
    ["Rynek", 0],
    ["Hidden", 0],
    ["Renamed", 0],
  ]);
  assert.equal(rows[1].parent.id, "Kampus");
});

test("only a backend without the list route falls back", () => {
  assert.equal(missingRoute(new ApiRequestError({ message: "Not Found", status: 404 })), true);
  assert.equal(missingRoute(new ApiRequestError({ message: "Method Not Allowed", status: 405 })), true);
  assert.equal(missingRoute(new ApiRequestError({ message: "Nie ma", status: 404, code: "not_found" })), false);
  assert.equal(missingRoute(new ApiRequestError({ message: "Bad", status: 400 })), false);
  assert.equal(missingRoute(new Error("offline")), false);
});
