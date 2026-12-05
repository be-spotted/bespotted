import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_SPOT_TOPICS,
  parseSpotTopics,
  prepareSpotTopics,
} from "../src/features/spots/topics.ts";

test("spot topics normalize and deduplicate before counting", () => {
  assert.deepEqual(parseSpotTopics(" Kawa, #kawa, PARK, pomoc "), [
    "kawa",
    "park",
    "pomoc",
  ]);
});

test("spot topics reject a sixth unique topic instead of silently truncating", () => {
  const topics = Array.from(
    { length: MAX_SPOT_TOPICS + 1 },
    (_, index) => `temat-${index}`,
  ).join(",");
  assert.equal(prepareSpotTopics(topics).error, "too_many");
  assert.equal(prepareSpotTopics("jeden,dwa,trzy,cztery,pięć").error, null);
});
