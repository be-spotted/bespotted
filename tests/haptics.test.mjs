import assert from "node:assert/strict";
import test from "node:test";

import { createHaptics } from "../src/lib/hapticFeedback.ts";
import { withActionHaptics } from "../src/features/map/actionHaptics.ts";

const recordingEngine = (fail) => {
  const calls = [];
  const settle = () => (fail === "reject" ? Promise.reject(new Error("off")) : Promise.resolve());
  const call = (name, arg) => {
    calls.push(arg ? `${name}:${arg}` : name);
    if (fail === "throw") throw new Error("unavailable");
    return settle();
  };
  return {
    calls,
    engine: {
      androidHaptic: (type) => call("android", type),
      lightImpact: () => call("light"),
      successNotification: () => call("success"),
    },
  };
};

test("web and unknown platforms never touch the engine", () => {
  for (const os of ["web", "windows", "macos"]) {
    const { calls, engine } = recordingEngine();
    const play = createHaptics(os, engine);
    for (const kind of ["toggle", "send", "sheetStop", "publish"]) play(kind);
    assert.deepEqual(calls, []);
  }
});

test("a missing engine is a no-op", () => {
  assert.doesNotThrow(() => createHaptics("ios", null)("publish"));
});

test("iOS uses the light impact, and success only for publish", () => {
  const { calls, engine } = recordingEngine();
  const play = createHaptics("ios", engine);
  for (const kind of ["toggle", "send", "sheetStop", "publish"]) play(kind);
  assert.deepEqual(calls, ["light", "light", "light", "success"]);
});

test("Android uses view haptics that follow the system setting", () => {
  const { calls, engine } = recordingEngine();
  const play = createHaptics("android", engine);
  for (const kind of ["toggle", "send", "sheetStop", "publish"]) play(kind);
  assert.deepEqual(calls, [
    "android:context-click",
    "android:context-click",
    "android:clock-tick",
    "android:confirm",
  ]);
});

test("a throwing or rejecting engine never surfaces an error", async () => {
  for (const fail of ["throw", "reject"]) {
    const { engine } = recordingEngine(fail);
    assert.doesNotThrow(() => createHaptics("ios", engine)("toggle"));
    assert.doesNotThrow(() => createHaptics("android", engine)("publish"));
  }
  await new Promise((resolve) => setImmediate(resolve));
});

test("only confirmed actions play feedback, and every event is still tracked", () => {
  const tracked = [];
  const played = [];
  const track = withActionHaptics(
    (event, properties) => tracked.push([event, properties]),
    (kind) => played.push(kind),
  );
  track("spot_like_toggled", { liked: true });
  track("spot_save_toggled", { saved: false });
  track("reply_sent");
  track("spot_created");
  track("spot_scheduled");
  track("feed_sheet_changed", { from: "peek", to: "full" });
  track("screen_map_opened");
  assert.deepEqual(played, ["toggle", "toggle", "send", "publish", "publish"]);
  assert.equal(tracked.length, 7);
  assert.deepEqual(tracked[0], ["spot_like_toggled", { liked: true }]);
});
