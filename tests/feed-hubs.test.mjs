import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { stabilizeHubCounts, buildCommunityHubs, buildLocalTopicHubs, buildRemoteTopicHubs, pickFeaturedTopicHubs, resolveActiveHub, selectDisplayedSpots, feedZoneFor, orderByDistanceZones, orderEvents } =
  await import("../src/features/map/feed/feedHubs.ts");
const { haversineKm, withSpotMetrics } = await import("../src/features/map/feed/spotMetrics.ts");
const { COPY } = await import("../src/i18n/copy.ts");
const { MEETUPS_HUB_ID, NEARBY_HUB_ID } =
  await import("../src/lib/configConstants.ts");

const t = COPY.en;
const POS = [21, 52];
const spot = (id, extra = {}) => {
  const { distanceKm = 1, ...rest } = extra;
  return withSpotMetrics(
    {
      id,
      latitude: 52,
      longitude: 21,
      caption: id,
      topics: "",
      isMeetup: false,
      authorId: `a-${id}`,
      authorName: "Ala",
      createdAt: "2026-11-03T10:00:00.000Z",
      ...rest,
    },
    distanceKm,
  );
};

test("haversine is zero at the same point and about 111 km per degree of latitude", () => {
  assert.equal(haversineKm({ latitude: 52, longitude: 21 }, POS), 0);
  assert.ok(Math.abs(haversineKm({ latitude: 53, longitude: 21 }, POS) - 111.19) < 0.1);
});

test("spot metrics expose topics and normalized search text", () => {
  const s = spot("x", { caption: "Żurek", topics: "jedzenie, rynek", isMeetup: true });
  assert.deepEqual(s.topicList, ["jedzenie", "rynek"]);
  assert.equal(s.captionNormalized, "zurek");
  assert.ok(s.searchableNormalized.includes("spotkanie"));
});

test("local topic hubs skip far spots, count people and rank by score", () => {
  const hubs = buildLocalTopicHubs(
    [
      spot("a", { topics: "kawa", likesCount: 1 }),
      spot("b", { topics: "kawa" }),
      spot("c", { topics: "rower" }),
      spot("far", { topics: "daleko", distanceKm: 99999 }),
    ],
    t,
  );
  assert.deepEqual(hubs.map((h) => h.topic), ["kawa", "rower"]);
  assert.equal(hubs[0].postsCount, 2);
  assert.equal(hubs[0].activePeopleCount, 2);
  assert.equal(hubs[0].score, 2 * 4 + 2 * 3 + 1);
});

test("remote topic hubs drop other kinds and fill a missing subtitle", () => {
  const hubs = buildRemoteTopicHubs(
    [
      { id: "", kind: "topic", topic: "kawa", title: "#kawa", subtitle: "", icon: "", postsCount: 1, activePeopleCount: 3, repliesCount: 0, likesCount: 0 },
      { id: "n", kind: "nearby", title: "n", subtitle: "", icon: "", postsCount: 1, activePeopleCount: 0, repliesCount: 0, likesCount: 0 },
    ],
    t,
  );
  assert.equal(hubs.length, 1);
  assert.equal(hubs[0].id, "topic:kawa");
  assert.equal(hubs[0].subtitle, `${t.hubForumSubtitle} · 3 people`);
});

test("community hubs keep their order and counts", () => {
  const spots = [
    spot("m", { isMeetup: true }),
    spot("s", { saved: true, likesCount: 1, distanceKm: 4 }),
    spot("near", { likesCount: 5, distanceKm: 0 }),
  ];
  const hubs = buildCommunityHubs(spots, [], t);
  assert.deepEqual(hubs.map((h) => h.id), [NEARBY_HUB_ID, MEETUPS_HUB_ID]);
  assert.deepEqual(hubs.map((h) => h.postsCount), [3, 1]);
});

test("the active topic stays featured even outside the top six", () => {
  const topics = Array.from({ length: 8 }, (_, i) => ({
    id: `topic:t${i}`, kind: "topic", topic: `t${i}`, title: `#t${i}`, subtitle: "", icon: "", postsCount: 8 - i, activePeopleCount: 0, repliesCount: 0, likesCount: 0,
  }));
  assert.equal(pickFeaturedTopicHubs(topics, NEARBY_HUB_ID).length, 6);
  const withActive = pickFeaturedTopicHubs(topics, "topic:t7");
  assert.equal(withActive[0].topic, "t7");
  assert.equal(withActive.length, 6);
});

test("an unknown topic hub resolves to an empty topic, anything else to the first hub", () => {
  const hubs = buildCommunityHubs([], [], t);
  assert.equal(resolveActiveHub(hubs, "topic:nowy", t).title, "#nowy");
  assert.equal(resolveActiveHub(hubs, "unknown", t).id, NEARBY_HUB_ID);
  assert.equal(resolveActiveHub(hubs, "rising", t).id, NEARBY_HUB_ID);
});

test("displayed spots follow the active hub", () => {
  const near = spot("near", { distanceKm: 1, likesCount: 9 });
  const far = spot("far", { distanceKm: 8, likesCount: 1, topics: "kawa" });
  const hot = spot("hot", { distanceKm: 12, likesCount: 8, saved: true, isMeetup: true });
  const spots = [near, far, hot];
  const select = (activeHubId, followingOnlyIds = null) =>
    selectDisplayedSpots({ activeHubId, followingOnlyIds, nearbySpots: spots, now: Date.now() }).map((s) => s.id);
  assert.deepEqual(select(NEARBY_HUB_ID), ["near", "far", "hot"]);
  assert.deepEqual(select("rising"), ["near", "far", "hot"]);
  assert.deepEqual(select(MEETUPS_HUB_ID), ["hot"]);
  assert.deepEqual(select("saved"), ["near", "far", "hot"]);
  assert.deepEqual(select("topic:kawa"), ["far"]);
  assert.deepEqual(select(NEARBY_HUB_ID, new Set(["a-far"])), ["far"]);
  assert.equal(spots[0].id, "near");
});

test("the Events feed lists coming events soonest first, then the ones under way", () => {
  const now = Date.parse("2026-11-21T12:00:00.000Z");
  const at = (hours) => new Date(now + hours * 3_600_000).toISOString();
  const event = (id, distanceKm, meetupStartsAt, createdAt = "2026-11-03T10:00:00.000Z") =>
    spot(id, { distanceKm, isMeetup: true, meetupStartsAt, createdAt });
  // Nearest first, as the list arrives: the order must not follow distance.
  const nearest = [
    event("dec-8", 0.5, at(17 * 24)),
    event("market", 1, at(-24 * 3)),
    event("no-time", 2, null),
    event("nov-22", 3, at(20)),
    event("running", 4, at(-1)),
    event("nov-23", 5, at(44)),
    spot("post", { distanceKm: 0.1 }),
  ];
  const ids = (list) => list.map((item) => item.id);
  assert.deepEqual(ids(orderEvents(nearest.filter((item) => item.isMeetup), now)), [
    "nov-22",
    "nov-23",
    "dec-8",
    "running",
    "market",
    "no-time",
  ]);
  const shown = selectDisplayedSpots({ activeHubId: MEETUPS_HUB_ID, followingOnlyIds: null, nearbySpots: nearest, now });
  assert.equal(shown[0].id, "nov-22");
  // A later page sorts into place: the whole loaded list is one order.
  const firstPage = orderEvents(nearest.slice(0, 3), now);
  const both = orderEvents([...firstPage, ...nearest.slice(3, 6)], now);
  assert.deepEqual(ids(both), ["nov-22", "nov-23", "dec-8", "running", "market", "no-time"]);
});

test("the nearby feed groups posts by distance zone, newest first in the near ones", () => {
  const at = (day) => `2026-11-0${day}T10:00:00.000Z`;
  const nearest = [
    spot("here-old", { distanceKm: 0.05, createdAt: at(1) }),
    spot("here-new", { distanceKm: 0.3, createdAt: at(5) }),
    spot("close-old", { distanceKm: 0.4, createdAt: at(2) }),
    spot("close-new", { distanceKm: 1, createdAt: at(6) }),
    spot("far-near", { distanceKm: 1.2, createdAt: at(1) }),
    spot("far-far", { distanceKm: 4, createdAt: at(7) }),
  ];
  assert.deepEqual(
    orderByDistanceZones(nearest).map((s) => s.id),
    ["here-new", "here-old", "close-new", "close-old", "far-near", "far-far"],
  );
  assert.deepEqual([0.3, 0.31, 1, 1.01].map(feedZoneFor), ["here", "close", "close", "farther"]);
  const select = (activeHubId, zoned) =>
    selectDisplayedSpots({ activeHubId, followingOnlyIds: null, nearbySpots: nearest, now: Date.now(), zoned })
      .map((s) => s.id);
  assert.equal(select(NEARBY_HUB_ID, true)[0], "here-new");
  assert.equal(select(NEARBY_HUB_ID, false)[0], "here-old");
  assert.equal(nearest[0].id, "here-old");
});

test("hub cards keep their counts while another hub filters the list", () => {
  const hub = (id, kind, postsCount) => ({ id, kind, postsCount });
  const known = new Map();
  stabilizeHubCounts(
    [hub(NEARBY_HUB_ID, "nearby", 26), hub(MEETUPS_HUB_ID, "meetups", 1)],
    NEARBY_HUB_ID,
    true,
    known,
  );
  const filtered = stabilizeHubCounts(
    [hub(NEARBY_HUB_ID, "nearby", 1), hub(MEETUPS_HUB_ID, "meetups", 1), hub("topic:pwr", "topic", 5)],
    MEETUPS_HUB_ID,
    false,
    known,
  );
  assert.deepEqual(
    filtered.map((item) => item.postsCount),
    [26, 1, 5],
  );
});
