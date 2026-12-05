import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { createSpotViewTracker } = await import("../src/features/spots/spotViewTracker.ts");

test("batches impressions and opens, deduplicates per session, and skips own/local posts", () => {
  const sent = [];
  const tracker = createSpotViewTracker({
    enabled: true,
    send: (batch) => sent.push(batch),
  });

  tracker.recordImpression({ id: "seed-1" });
  tracker.recordImpression({ id: "local-1" });
  tracker.recordImpression({ id: "s1", mine: true });
  tracker.recordImpression({ id: "s2" });
  tracker.recordImpression({ id: "s2" });
  tracker.recordOpen({ id: "s2" });
  tracker.recordOpen({ id: "s2" });
  tracker.flush();

  assert.deepEqual(sent, [{ impressions: ["s2"], opens: ["s2"] }]);

  tracker.recordImpression({ id: "s2" });
  tracker.recordOpen({ id: "s2" });
  tracker.flush();
  assert.equal(sent.length, 1);

  tracker.dispose();
});

test("flushes pending views when batch size hits 25 and on dispose", () => {
  const sent = [];
  const tracker = createSpotViewTracker({
    enabled: true,
    send: (batch) => sent.push(batch),
  });

  for (let i = 1; i <= 25; i++) {
    tracker.recordImpression({ id: `spot-${i}` });
  }
  assert.equal(sent.length, 1);
  assert.equal(sent[0].impressions.length, 25);

  tracker.recordOpen({ id: "spot-26" });
  tracker.dispose();
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[1], { opens: ["spot-26"] });
});

test("disabled tracker records nothing", () => {
  const sent = [];
  const tracker = createSpotViewTracker({
    enabled: false,
    send: (batch) => sent.push(batch),
  });
  tracker.recordImpression({ id: "s1" });
  tracker.recordOpen({ id: "s1" });
  tracker.flush();
  assert.deepEqual(sent, []);
});

test("remains usable when reactivated after dispose (StrictMode remount)", () => {
  const sent = [];
  const tracker = createSpotViewTracker({
    enabled: true,
    send: (batch) => sent.push(batch),
  });
  tracker.dispose();
  tracker.setEnabled(true);
  tracker.recordOpen({ id: "s1" });
  tracker.flush();
  assert.deepEqual(sent, [{ opens: ["s1"] }]);
});
