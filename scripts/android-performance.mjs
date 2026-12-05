#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";

import {
  hasEmptyFeedArea,
  hasOpenFeedHierarchy,
  hierarchyNodeBounds,
  NEARBY_LABELS,
  parseAdbDevices,
  parseAmStart,
  parseGfxInfo,
  parseWindowSize,
  selectAdbDevice,
  SHOW_LIST_LABELS,
} from "./android-device-utils.mjs";

const PACKAGE = process.env.ANDROID_PACKAGE ?? "app.bespotted.mobile";
const ACTIVITY = `${PACKAGE}/.MainActivity`;
const MAX_COLD_START_MS = Number(process.env.MAX_COLD_START_MS ?? 4_000);
const MAX_JANK_PERCENT = Number(process.env.MAX_JANK_PERCENT ?? 20);
const SCENARIO = process.env.PERF_SCENARIO ?? "list";
const SCENARIO_LABELS = { list: "Lista", map: "Mapa", cards: "Karty" };
const FEED_WAIT_MS = 20_000;
const HIERARCHY_PATH = "/sdcard/bespotted-performance.xml";

function run(binary, args) {
  const result = spawnSync(binary, args, { encoding: "utf8" });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${binary} ${args.join(" ")} nie powiodło się.\n${result.stderr}`);
  }
  return `${result.stdout ?? ""}${result.stderr ?? ""}`;
}

try {
  if (!Object.hasOwn(SCENARIO_LABELS, SCENARIO)) {
    throw new Error(
      `Nieznany PERF_SCENARIO "${SCENARIO}". Dostępne: ${Object.keys(SCENARIO_LABELS).join(", ")}.`,
    );
  }
  const devices = parseAdbDevices(run("adb", ["devices", "-l"]));
  const device = selectAdbDevice(devices, process.env.ANDROID_SERIAL);
  const adb = (...args) => run("adb", ["-s", device.serial, ...args]);
  const readHierarchy = () => {
    adb("shell", "uiautomator", "dump", HIERARCHY_PATH);
    return adb("shell", "cat", HIERARCHY_PATH);
  };

  adb("shell", "am", "force-stop", PACKAGE);
  const start = parseAmStart(adb("shell", "am", "start", "-W", "-n", ACTIVITY));
  if (start.status.toLowerCase() !== "ok" || start.totalTime === null) {
    throw new Error("Android nie zwrócił poprawnego pomiaru cold startu.");
  }
  if (start.totalTime > MAX_COLD_START_MS) {
    throw new Error(
      `Cold start ${start.totalTime} ms przekracza budżet ${MAX_COLD_START_MS} ms.`,
    );
  }

  // Cold start has its own budget above. The feed arrives from the network, so
  // wait for it instead of guessing a delay.
  const feedDeadline = Date.now() + FEED_WAIT_MS;
  let hierarchy = readHierarchy();
  while (!hasOpenFeedHierarchy(hierarchy) && Date.now() < feedDeadline) {
    await wait(1_000);
    hierarchy = readHierarchy();
  }
  if (!hasOpenFeedHierarchy(hierarchy)) {
    throw new Error(
      "Test wydajności wymaga otwartego feedu. Zamknij kartę zgody i aktywne ekrany, potem uruchom test ponownie.",
    );
  }
  const tapNode = (bounds, y = Math.round((bounds.top + bounds.bottom) / 2)) =>
    adb(
      "shell",
      "input",
      "tap",
      String(Math.round((bounds.left + bounds.right) / 2)),
      String(y),
    );
  // The map opens where it was left and the feed holds the posts of its area:
  // a map zoomed in on one pin leaves a list of two rows. The first feed name
  // goes back to the feed around the person, so runs compare.
  const nearby = hierarchyNodeBounds(hierarchy, NEARBY_LABELS);
  if (!nearby) throw new Error("Nie znaleziono nazwy feedu okolicy.");
  tapNode(nearby);
  await wait(3_000);
  hierarchy = readHierarchy();
  if (hasEmptyFeedArea(hierarchy)) {
    throw new Error("Brak wpisów w okolicy. Test wymaga feedu z wpisami.");
  }
  const showList = hierarchyNodeBounds(hierarchy, SHOW_LIST_LABELS);
  if (!showList) {
    throw new Error("Nie znaleziono przycisku listy wpisów na ekranie mapy.");
  }
  const size = parseWindowSize(adb("shell", "wm", "size"));
  if (!size) throw new Error("Nie udało się odczytać rozmiaru ekranu.");
  const share = (value) => Math.round(size.height * value);
  const middle = Math.round(size.width / 2);
  const swipe = ([fromX, fromY], [toX, toY]) =>
    adb("shell", "input", "swipe", ...[fromX, fromY, toX, toY, 280].map(String));

  // The home screen opens on the map with a row of cards under the feed names.
  // Each scenario returns the two ends of its swipe. The samples swipe there
  // and back, so the screen stays in place between them.
  const scenarios = {
    // The list over the whole screen. The feed names cover the button below
    // its grab handle, so tap the handle.
    list: async () => {
      tapNode(showList, showList.top + 16);
      // Let the list finish opening and its first rows load their pictures.
      await wait(2_500);
      const ends = [
        [middle, share(0.71)],
        [middle, share(0.27)],
      ];
      // Swipes in one direction reach the end of a short feed after a few, and
      // the rest only pull Android's overscroll stretch, which draws the list
      // through an off-screen layer. Move into the list once, so the samples
      // measure rows going by.
      for (let index = 0; index < 2; index += 1) {
        swipe(ends[0], ends[1]);
        await wait(180);
      }
      await wait(1_000);
      return ends;
    },
    // A finger pans the map above the cards.
    map: async () => {
      const low = showList.top - share(0.15);
      return [
        [middle, low],
        [middle, low - share(0.25)],
      ];
    },
    // The row of cards: every swipe also moves the map to the next card's pin.
    cards: async () => {
      const y = showList.bottom + share(0.05);
      return [
        [Math.round(size.width * 0.8), y],
        [Math.round(size.width * 0.2), y],
      ];
    },
  };
  const [near, far] = await scenarios[SCENARIO]();

  const frameSamples = [];
  for (let sample = 0; sample < 3; sample += 1) {
    adb("shell", "dumpsys", "gfxinfo", PACKAGE, "reset");
    for (let index = 0; index < 12; index += 1) {
      if (index % 2 === 0) swipe(near, far);
      else swipe(far, near);
      await wait(180);
    }
    await wait(500);
    const frames = parseGfxInfo(adb("shell", "dumpsys", "gfxinfo", PACKAGE));
    if (frames.totalFrames === null || frames.jankyPercent === null) {
      throw new Error("Nie udało się odczytać statystyk klatek z gfxinfo.");
    }
    if (frames.totalFrames < 10) {
      throw new Error(`Za mało klatek do wiarygodnego pomiaru: ${frames.totalFrames}.`);
    }
    frameSamples.push(frames);
  }

  const sortedJank = frameSamples
    .map((sample) => sample.jankyPercent)
    .sort((left, right) => left - right);
  const medianJank = sortedJank[1];

  console.log(`Android: ${device.model} (${device.serial})`);
  console.log(`Cold start: ${start.totalTime} ms / budżet ${MAX_COLD_START_MS} ms`);
  for (const [index, frames] of frameSamples.entries()) {
    console.log(
      `${SCENARIO_LABELS[SCENARIO]}, próbka ${index + 1}: ${frames.totalFrames} klatek, jank ${frames.jankyPercent}%, ` +
        `p50/p90/p99 ${frames.p50Ms}/${frames.p90Ms}/${frames.p99Ms} ms, ` +
        `wolny wątek UI ${frames.slowUiThread}, wolne rysowanie ${frames.slowDrawCommands}, ` +
        `wolne bitmapy ${frames.slowBitmapUploads}`,
    );
  }
  console.log(`Mediana jank: ${medianJank}% / budżet ${MAX_JANK_PERCENT}%`);
  if (medianJank > MAX_JANK_PERCENT) {
    throw new Error(
      `Mediana jank ${medianJank}% przekracza budżet ${MAX_JANK_PERCENT}%.`,
    );
  }
  console.log("Bramka wydajności Android: OK");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
