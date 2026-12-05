import assert from "node:assert/strict";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { calmFeedList, keepOrder } = await import("../src/features/map/feed/feedListOrder.ts");
const { dropRows, enteringIds, nextRows } = await import("../src/features/map/feed/feedRows.ts");
const { anchoredScrollTop, pickAnchor, rowMoves } = await import("../webapp/src/features/map/feedScrollAnchor.ts");
const { areaContains, nearlySameArea } = await import("../src/features/map/feed/feedArea.ts");
const { reusableAreaList } = await import("../src/features/map/feed/feedAreaReuse.ts");

const ids = (list) => list.map((item) => item.id);
const PWR = [17.0617, 51.1079];
const KM_LAT = 1 / 111.32;
const KM_LNG = 1 / (111.32 * Math.cos((PWR[1] * Math.PI) / 180));
const post = (id, east = 0, north = 0) => ({
  id,
  latitude: PWR[1] + north * KM_LAT,
  longitude: PWR[0] + east * KM_LNG,
});
const areaAt = (east, north, radiusKm) => ({ center: [PWR[0] + east * KM_LNG, PWR[1] + north * KM_LAT], radiusKm });
const byDistance = (list, area) =>
  [...list].sort(
    (a, b) =>
      Math.hypot(a.latitude - area.center[1], a.longitude - area.center[0]) -
      Math.hypot(b.latitude - area.center[1], b.longitude - area.center[0]),
  );

test("posts that stay keep their order, new ones follow their predecessor", () => {
  const [a, b, c, d, e] = ["a", "b", "c", "d", "e"].map((id) => ({ id }));
  // Kept: b then a, as before, although the target now puts a first; d
  // follows a and e follows b, as in the target.
  assert.deepEqual(ids(keepOrder(["b", "a", "c"], [a, d, b, e])), ["b", "e", "a", "d"]);
  // A new post first in the target goes first.
  assert.deepEqual(ids(keepOrder(["a", "b"], [d, a, b])), ["d", "a", "b"]);
  // Leaving posts are simply gone.
  assert.deepEqual(ids(keepOrder(["a", "b", "c"], [c, a])), ["a", "c"]);
  // Nothing in common: the target order.
  assert.deepEqual(ids(keepOrder(["x", "y"], [e, d])), ["e", "d"]);
  // Items are the target's objects, so fresh data reaches the rows.
  const fresh = { id: "a", likes: 3 };
  assert.equal(keepOrder(["a"], [fresh])[0], fresh);
});

test("a pan keeps the rows in view and adds the posts the map already holds", () => {
  const near = [post("p1", 0, 0), post("p2", 0.7, 0), post("p3", 1.5, 0)];
  const previous = { key: "feed", area: true, list: byDistance(near, areaAt(0, 0, 2)) };
  const pendingArea = areaAt(1.5, 0, 1);
  const known = [...near, post("p4", 2, 0.3), post("far", 9, 0)];
  const list = calmFeedList({
    previous,
    key: "feed",
    target: previous.list,
    pendingArea,
    leavingArea: false,
    known,
    areaMode: true,
    order: byDistance,
  });
  // p1 left the area, p2 and p3 keep their order, p4 joins after p3.
  assert.deepEqual(ids(list), ["p2", "p3", "p4"]);
});

test("an area with nothing known keeps the current rows until the list arrives", () => {
  const previous = { key: "feed", area: true, list: [post("p1")] };
  const list = calmFeedList({
    previous,
    key: "feed",
    target: previous.list,
    pendingArea: areaAt(40, 0, 1),
    leavingArea: false,
    known: [post("p1")],
    areaMode: true,
    order: byDistance,
  });
  assert.equal(list, previous.list);
});

test("the server's answer reconciles without reshuffling", () => {
  const previous = { key: "feed", area: true, list: [post("p3"), post("p2"), post("p4")] };
  const target = [post("p2"), post("p5"), post("p3")];
  const list = calmFeedList({ previous, key: "feed", target, pendingArea: null, leavingArea: false, known: [], areaMode: true, order: byDistance });
  assert.deepEqual(ids(list), ["p3", "p2", "p5"]);
  const again = calmFeedList({
    previous: { key: "feed", area: true, list },
    key: "feed",
    target,
    pendingArea: null,
    leavingArea: false,
    known: [],
    areaMode: true,
    order: byDistance,
  });
  assert.equal(again, list);
});

test("another feed, or the way back to the surroundings, shows the feed's own order", () => {
  const target = [post("b"), post("a")];
  const base = { target, pendingArea: null, leavingArea: false, known: [], order: byDistance };
  const previous = { key: "feed", area: true, list: [post("a"), post("b")] };
  assert.equal(calmFeedList({ ...base, previous, key: "other", areaMode: true }), target);
  assert.equal(calmFeedList({ ...base, previous, key: "feed", areaMode: false }), target);
  // Until the surroundings' list arrives, the area's rows stay.
  assert.equal(calmFeedList({ ...base, previous, key: "feed", areaMode: false, leavingArea: true }), previous.list);
  // The nearby feed follows its own order rule (zones, newest first).
  const nearby = { key: "feed", area: false, list: [post("a"), post("b")] };
  assert.deepEqual(ids(calmFeedList({ ...base, previous: nearby, key: "feed", areaMode: false })), ["b", "a"]);
});

test("rows that leave stay in place on their way out", () => {
  const shown = (list) => nextRows([], list, () => false);
  const rows = shown([{ id: "a" }, { id: "b" }, { id: "c" }]);
  const next = nextRows(rows, [{ id: "a" }, { id: "d" }, { id: "c" }], () => false);
  assert.deepEqual(
    next.map((row) => `${row.id}:${row.phase}`),
    ["a:shown", "b:leaving", "d:shown", "c:shown"],
  );
  assert.deepEqual(enteringIds(rows, next), ["d"]);
  // Dropped once the exit is over.
  assert.deepEqual(ids(dropRows(next, new Set(["b"]))), ["a", "d", "c"]);
  // A row that comes back before it is gone is shown again, same place.
  const back = nextRows(next, [{ id: "a" }, { id: "b" }, { id: "c" }], () => false);
  assert.deepEqual(back.map((row) => `${row.id}:${row.phase}`), ["a:shown", "b:shown", "d:leaving", "c:shown"]);
});

test("a row under the pointer is held until it is let go", () => {
  const b = { id: "b" };
  const rows = nextRows([], [{ id: "a" }, b], () => false);
  const held = nextRows(rows, [b], (id) => id === "a");
  assert.deepEqual(held.map((row) => `${row.id}:${row.phase}`), ["a:held", "b:shown"]);
  // Dropping only removes leaving rows.
  assert.equal(dropRows(held, new Set(["a"])), held);
  const released = nextRows(held, [b], () => false);
  assert.deepEqual(released.map((row) => `${row.id}:${row.phase}`), ["a:leaving", "b:shown"]);
  // Nothing changed: the same rows, so no new render work.
  assert.equal(nextRows(released, [b], () => false), released);
});

test("the scroll anchor is the reader's row", () => {
  const boxes = [
    { id: "a", top: -300, bottom: -100 },
    { id: "b", top: -100, bottom: 50 },
    { id: "c", top: 50, bottom: 250 },
  ];
  const stays = () => true;
  // A list at the top has no anchor: it stays at the top.
  assert.equal(pickAnchor(boxes, { scrollTop: 0, preferred: null, stays }), null);
  // Scrolled: the first row still in view.
  assert.deepEqual(pickAnchor(boxes, { scrollTop: 400, preferred: null, stays }), { id: "b", offset: -100 });
  // A row that leaves cannot hold the place.
  assert.deepEqual(pickAnchor(boxes, { scrollTop: 400, preferred: null, stays: (id) => id !== "b" }), { id: "c", offset: 50 });
  // The row under the pointer wins, even at the top.
  assert.deepEqual(pickAnchor(boxes, { scrollTop: 0, preferred: "c", stays }), { id: "c", offset: 50 });
});

test("the scroll position follows the anchor and stays in range", () => {
  // Two rows of 180px came in above: scroll down by as much.
  assert.equal(anchoredScrollTop(400, { id: "b", offset: -100 }, 260, 2000), 760);
  // A row of 200px left above: scroll up by as much.
  assert.equal(anchoredScrollTop(400, { id: "b", offset: -100 }, -300, 2000), 200);
  assert.equal(anchoredScrollTop(100, { id: "b", offset: 0 }, -500, 2000), 0);
  assert.equal(anchoredScrollTop(1900, { id: "b", offset: 0 }, 500, 2000), 2000);
});

test("only rows the reader can see, below the anchor, move", () => {
  assert.equal(rowMoves({ id: "a", top: 100, bottom: 300 }, 800, false), true);
  assert.equal(rowMoves({ id: "a", top: 100, bottom: 300 }, 800, true), false);
  assert.equal(rowMoves({ id: "a", top: 900, bottom: 1100 }, 800, false), false);
  assert.equal(rowMoves({ id: "a", top: -400, bottom: -1 }, 800, false), false);
});

test("a zoom inside a list that was not full needs no new load", () => {
  const shown = { base: "guest:nearby:all", area: areaAt(0, 0, 2), complete: true };
  const list = [post("in", 0.2, 0.2), post("edge", 1.8, 0)];
  const zoomed = areaAt(0, 0, 1);
  assert.deepEqual(ids(reusableAreaList(shown, list, "guest:nearby:all", zoomed)), ["in"]);
  // A full page may hide posts, another feed is another list.
  assert.equal(reusableAreaList({ ...shown, complete: false }, list, "guest:nearby:all", zoomed), null);
  assert.equal(reusableAreaList(shown, list, "guest:events:all", zoomed), null);
  assert.equal(reusableAreaList(null, list, "guest:nearby:all", zoomed), null);
  // A pan past the loaded box, or a zoom out, needs the server.
  assert.equal(reusableAreaList(shown, list, "guest:nearby:all", areaAt(1.5, 0, 1)), null);
  assert.equal(reusableAreaList(shown, list, "guest:nearby:all", areaAt(0, 0, 3)), null);
});

test("area containment and moves too small to matter", () => {
  assert.equal(areaContains(areaAt(0, 0, 2), areaAt(0.5, 0.5, 1)), true);
  assert.equal(areaContains(areaAt(0, 0, 2), areaAt(1.5, 0, 1)), false);
  assert.equal(areaContains(areaAt(0, 0, 1), areaAt(0, 0, 2)), false);
  assert.equal(nearlySameArea(areaAt(0, 0, 4), areaAt(0.05, 0, 4)), true);
  assert.equal(nearlySameArea(areaAt(0, 0, 4), areaAt(0.5, 0, 4)), false);
  assert.equal(nearlySameArea(areaAt(0, 0, 4), areaAt(0, 0, 4.5)), false);
});
