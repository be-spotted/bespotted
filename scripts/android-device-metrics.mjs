#!/usr/bin/env node
import { spawnSync } from "node:child_process";

import {
  parseAdbDevices,
  parseMemoryInfo,
  parsePackagePaths,
  parsePackageStorage,
  parseRunAsStorage,
  selectAdbDevice,
} from "./android-device-utils.mjs";

const packageName =
  process.env.ANDROID_PACKAGE ?? "app.bespotted.mobile";

function run(binary, args, allowFailure = false) {
  const result = spawnSync(binary, args, { encoding: "utf8" });
  if (result.error) throw result.error;
  if (result.status !== 0 && !allowFailure) {
    throw new Error(`${binary} ${args.join(" ")} failed: ${result.stderr}`);
  }
  return `${result.stdout ?? ""}${result.stderr ?? ""}`;
}

try {
  const devices = parseAdbDevices(run("adb", ["devices", "-l"]));
  const device = selectAdbDevice(devices, process.env.ANDROID_SERIAL);
  const adb = (...args) => run("adb", ["-s", device.serial, ...args]);
  const adbAllowFailure = (...args) =>
    run("adb", ["-s", device.serial, ...args], true);
  let storage = parsePackageStorage(
    adb("shell", "dumpsys", "diskstats", "--force"),
    packageName,
  );
  let storageSource = "diskstats";
  if (!storage) {
    const packageListing = adb(
      "shell",
      "cmd",
      "package",
      "list",
      "packages",
      packageName,
    );
    if (!packageListing.split(/\r?\n/).includes(`package:${packageName}`)) {
      throw new Error(`Package ${packageName} is not installed`);
    }
    const packagePaths = parsePackagePaths(
      adb("shell", "pm", "path", packageName),
    );
    const appBytes = packagePaths.reduce((total, path) => {
      const value = Number(
        adbAllowFailure("shell", "stat", "-c", "%s", path).trim(),
      );
      return total + (Number.isFinite(value) ? value : 0);
    }, 0);
    const runAsSizes = adbAllowFailure(
      "shell",
      "run-as",
      packageName,
      "du",
      "-sk",
      "cache",
      "code_cache",
      "files",
      "databases",
      "shared_prefs",
      "no_backup",
    );
    storage = parseRunAsStorage(runAsSizes, appBytes || null);
    storageSource = "run-as-fallback";
  }
  const memory = parseMemoryInfo(
    adb("shell", "dumpsys", "meminfo", packageName),
  );
  const dataFilesystem = adb("shell", "df", "-k", "/data")
    .trim()
    .split(/\r?\n/)
    .at(-1);
  console.log(
    JSON.stringify(
      {
        device: { model: device.model, serial: device.serial },
        packageName,
        storage,
        storageSource,
        memory,
        dataFilesystem,
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
