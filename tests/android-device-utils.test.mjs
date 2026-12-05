import assert from "node:assert/strict";
import test from "node:test";

import {
  fatalLogLines,
  hasAppErrorBoundary,
  hasEmptyFeedArea,
  hasOpenFeedHierarchy,
  hierarchyNodeBounds,
  parseAdbDevices,
  parseAmStart,
  parseGfxInfo,
  parseMemoryInfo,
  parsePackagePaths,
  parsePackageUids,
  parsePackageStorage,
  parseRunAsStorage,
  parseWindowSize,
  selectAdbDevice,
} from "../scripts/android-device-utils.mjs";

test("ADB device parser keeps authorized physical devices", () => {
  const devices = parseAdbDevices(
    "List of devices attached\nabc123 device product:tokay model:Pixel_9a device:tokay\noffline offline\n",
  );
  assert.deepEqual(devices[0], {
    model: "Pixel 9a",
    serial: "abc123",
    state: "device",
  });
  assert.equal(selectAdbDevice(devices).serial, "abc123");
  assert.deepEqual(
    parsePackageUids("package:app.bespotted.mobile uid:10238,1010238"),
    ["10238", "1010238"],
  );
});

test("critical log parser scopes process crashes to the Bespotted UID", () => {
  const lines = fatalLogLines(
    [
      "07-10 20:00:00.000 10001 111 111 F libc: Fatal signal 6 in another.app",
      "07-10 20:00:01.000 10238 222 222 E AndroidRuntime: FATAL EXCEPTION: main",
      "07-10 20:00:01.100 10238 222 223 E ReactNativeJS: TypeError: bad",
    ].join("\n"),
    ["10238"],
  );
  assert.equal(lines.length, 2);
  assert.match(lines[0], /FATAL EXCEPTION/);
  assert.match(lines[1], /TypeError/);
  assert.deepEqual(
    fatalLogLines(
      "07-10 20:00:00.000 10001 111 111 F libc: Fatal signal 6 in another.app",
      ["10238"],
    ),
    [],
  );
  assert.equal(
    fatalLogLines("E/ActivityManager: ANR in app.bespotted.mobile", ["10238"])
      .length,
    1,
  );
});

test("Android smoke detects the localized app error boundary", () => {
  assert.equal(
    hasAppErrorBoundary('<node text="Bespotted napotkał błąd"/>'),
    true,
  );
  assert.equal(
    hasAppErrorBoundary('<node text="Bespotted encountered an error"/>'),
    true,
  );
  assert.equal(hasAppErrorBoundary('<node text="Okolica"/>'), false);
});

test("Android performance parsers read cold start and jank", () => {
  assert.deepEqual(parseAmStart("Status: ok\nTotalTime: 1234\n"), {
    status: "ok",
    totalTime: 1234,
  });
  assert.deepEqual(
    parseGfxInfo(
      [
        "Total frames rendered: 120",
        "Janky frames: 9 (7.50%)",
        "Janky frames (legacy): 40 (33.33%)",
        "50th percentile: 11ms",
        "90th percentile: 17ms",
        "99th percentile: 22ms",
        "Number Slow UI thread: 3",
        "Number Slow bitmap uploads: 1",
        "Number Slow issue draw commands: 65",
        "50th gpu percentile: 4ms",
      ].join("\n"),
    ),
    {
      jankyFrames: 9,
      jankyPercent: 7.5,
      p50Ms: 11,
      p90Ms: 17,
      p99Ms: 22,
      slowBitmapUploads: 1,
      slowDrawCommands: 65,
      slowUiThread: 3,
      totalFrames: 120,
    },
  );
  assert.equal(parseGfxInfo("Total frames rendered: 0\n").jankyPercent, null);
  assert.deepEqual(
    parsePackageStorage(
      'Package Names: ["one","app.bespotted.mobile"]\nApp Sizes: [10,20]\nApp Data Sizes: [30,40]\nCache Sizes: [50,60]\n',
      "app.bespotted.mobile",
    ),
    { appBytes: 20, cacheBytes: 60, dataBytes: 40 },
  );
  assert.deepEqual(
    parsePackagePaths("package:/data/app/base.apk\npackage:/data/app/split.apk\n"),
    ["/data/app/base.apk", "/data/app/split.apk"],
  );
  assert.deepEqual(
    parseRunAsStorage(
      "12018 cache\n64 code_cache\n2660 files\n248 databases\n28 shared_prefs\n",
      72_710_355,
    ),
    {
      appBytes: 72_710_355,
      cacheBytes: 12_082 * 1024,
      dataBytes: 2_936 * 1024,
    },
  );
  assert.deepEqual(
    parseMemoryInfo(
      "TOTAL PSS: 12345 TOTAL RSS: 23456 TOTAL SWAP PSS: 3456",
    ),
    {
      pssKiB: 12345,
      rssKiB: 23456,
      swapKiB: 3456,
      swapMetric: "pss",
    },
  );
  assert.deepEqual(
    parseMemoryInfo(
      "TOTAL PSS: 661268 TOTAL RSS: 762216 TOTAL SWAP (KB): 176",
    ),
    {
      pssKiB: 661268,
      rssKiB: 762216,
      swapKiB: 176,
      swapMetric: "total",
    },
  );
});

test("Android performance gate recognizes the open home screen", () => {
  assert.equal(
    hasOpenFeedHierarchy('<node content-desc="Które wpisy pokazać"/>'),
    true,
  );
  assert.equal(
    hasOpenFeedHierarchy('<node content-desc="Which posts to show"/>'),
    true,
  );
  assert.equal(
    hasOpenFeedHierarchy(
      '<node content-desc="Które wpisy pokazać"/><node text="Zezwolić na analitykę?"/>',
    ),
    false,
  );
  assert.equal(hasOpenFeedHierarchy('<node text="Pokaż wpisy"/>'), false);
  assert.equal(
    hasEmptyFeedArea('<node text="Brak wpisów w tym obszarze."/>'),
    true,
  );
  assert.equal(hasEmptyFeedArea('<node text="Okolica"/>'), false);
});

test("Android performance gate finds a control on the screen", () => {
  const hierarchy =
    '<node text="" content-desc="Które wpisy pokazać" bounds="[22,1808][1080,1929]" />' +
    '<node text="" content-desc="Pokaż listę wpisów" bounds="[0,1775][1080,1929]" />';
  assert.deepEqual(hierarchyNodeBounds(hierarchy, ["Pokaż listę wpisów"]), {
    bottom: 1929,
    left: 0,
    right: 1080,
    top: 1775,
  });
  assert.equal(hierarchyNodeBounds(hierarchy, ["Show the list of posts"]), null);
  // The sheet carries the name of its feed, and so does the feed name in it.
  assert.deepEqual(
    hierarchyNodeBounds(
      '<node content-desc="Okolica" bounds="[0,1775][1080,2180]" />' +
        '<node content-desc="Okolica" bounds="[22,1808][188,1929]" />' +
        '<node text="Okolica" bounds="[44,1830][166,1874]" />',
      ["Okolica", "Nearby"],
    ),
    { bottom: 1874, left: 44, right: 166, top: 1830 },
  );
  assert.deepEqual(parseWindowSize("Physical size: 1080x2400\n"), {
    height: 2400,
    width: 1080,
  });
  assert.deepEqual(
    parseWindowSize("Physical size: 1080x2400\nOverride size: 720x1600\n"),
    { height: 1600, width: 720 },
  );
  assert.equal(parseWindowSize("error"), null);
});
