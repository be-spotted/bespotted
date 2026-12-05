import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { placeForPoint } = await import("../src/features/map/placeHubs.ts");
const { withSpotMetrics } = await import("../src/features/map/feed/spotMetrics.ts");
const { resolveMediaUrl, signedMediaExpiry, stableMediaCacheKey } = await import("../src/lib/mediaUrl.ts");

test("the nearest place is found the same by latitude as by measuring every place", () => {
  let seed = 11;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const places = Array.from({ length: 300 }, (_, index) => ({
    id: `cafe|P${index}|${index}`,
    name: `P${index}`,
    green: index % 5 === 0,
    latitude: 51.1 + random() * 0.02,
    longitude: 17.03 + random() * 0.03,
  }));
  const metersBetween = (a, b) => {
    const latitude = ((a.latitude + b.latitude) / 2) * (Math.PI / 180);
    return Math.hypot((b.longitude - a.longitude) * 111_320 * Math.cos(latitude), (b.latitude - a.latitude) * 110_540);
  };
  const reachAt = (zoom) => (120 * 40_075_016.686 * Math.cos((places[0].latitude * Math.PI) / 180)) / (512 * 2 ** zoom);
  let found = 0;
  for (const zoom of [14, 15]) {
    for (let index = 0; index < 200; index += 1) {
      const point = { latitude: 51.1 + random() * 0.02, longitude: 17.03 + random() * 0.03 };
      let best = null;
      for (const place of places) {
        const meters = metersBetween(point, place);
        if (meters > Math.min(place.green ? 200 : 90, reachAt(zoom))) continue;
        const score = meters * (place.green ? 0.6 : 1);
        if (!best || score < best.score) best = { place, score };
      }
      if (best) found += 1;
      assert.equal(placeForPoint(point, places, [], zoom)?.id, best?.place.id);
    }
  }
  assert.ok(found > 50);
});

test("copies of one post share their search text and keep their own distance", () => {
  const post = { id: "a", caption: "Kawa na Rynku", topics: "kawa", authorName: "Ala", isMeetup: false, createdAt: "2026-11-03T10:00:00.000Z" };
  const first = withSpotMetrics(post, 1);
  const second = withSpotMetrics({ ...post, id: "b" }, 2);
  assert.equal(first.searchableTokens, second.searchableTokens);
  assert.deepEqual([first.id, first.distanceKm, second.id, second.distanceKm], ["a", 1, "b", 2]);
  assert.notEqual(withSpotMetrics({ ...post, caption: "Herbata" }, 1).captionNormalized, first.captionNormalized);
});

test("a remembered media address answers the same again, and per API", () => {
  const api = "https://api.example.org";
  for (let round = 0; round < 2; round += 1) {
    assert.equal(resolveMediaUrl(" /uploads/a.jpg ", api), `${api}/uploads/a.jpg`);
    assert.equal(resolveMediaUrl("/uploads/a.jpg", "https://other.example.org"), "https://other.example.org/uploads/a.jpg");
    assert.equal(resolveMediaUrl("javascript:alert(1)", api), null);
    assert.equal(signedMediaExpiry("https://x.org/a?expires=1700000000"), 1700000000);
    assert.equal(signedMediaExpiry("https://x.org/a"), null);
    assert.equal(stableMediaCacheKey("https://x.org/a?expires=1"), "bespotted-media:x.org/a");
  }
});
