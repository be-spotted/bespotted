import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { firstRowSlots, switchRowFeed } = await import(new URL("../webapp/src/features/map/useFeedRowMemory.ts", import.meta.url).href);

const camera = { center: [17.03, 51.1], zoom: 16.2, bearing: 0, pitch: 0 };

test("a topic list starts its own row that follows its first card", () => {
  const events = firstRowSlots("events:false", false);
  events.slot.current = { ...events.slot.current, cardId: "violin", camera };
  const topic = switchRowFeed(events, "topic:pwr:false", true);
  assert.notEqual(topic.slot, events.slot);
  assert.equal(topic.slot.current.restart, true);
  assert.equal(topic.slot.current.cardId, null);
});

test("closing a topic list gives back the row it replaced, card and camera", () => {
  const events = firstRowSlots("events:false", false);
  const kept = events.slot;
  kept.current = { ...kept.current, cardId: "violin", camera };
  const topic = switchRowFeed(events, "topic:pwr:false", true);
  topic.slot.current = { ...topic.slot.current, cardId: "wyspa" };
  const other = switchRowFeed(topic, "topic:rynek:false", true);
  const back = switchRowFeed(other, "events:false", false);
  assert.equal(back.slot, kept);
  assert.equal(back.slot.current.cardId, "violin");
  assert.deepEqual(back.slot.current.camera, camera);
  assert.equal(back.beforeTopic, null);
});

test("a topic closed into a feed it did not replace starts that feed over", () => {
  const nearby = firstRowSlots("nearby:false", false);
  const topic = switchRowFeed(nearby, "topic:pwr:false", true);
  const back = switchRowFeed(topic, "events:false", false);
  assert.notEqual(back.slot, nearby.slot);
  assert.equal(back.slot.current.restart, true);
});

test("a switch between feeds keeps the slot, so a tap's restart carries over", () => {
  const nearby = firstRowSlots("nearby:false", false);
  nearby.slot.current = { ...nearby.slot.current, restart: true };
  const events = switchRowFeed(nearby, "events:false", false);
  assert.equal(events.slot, nearby.slot);
  assert.equal(switchRowFeed(events, "events:false", false), events);
});
