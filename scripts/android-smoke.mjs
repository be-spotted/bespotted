#!/usr/bin/env node
import { existsSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import {
  fatalLogLines,
  hasAppErrorBoundary,
  parseAdbDevices,
  parsePackageUids,
  selectAdbDevice,
} from "./android-device-utils.mjs";

const PACKAGE = "app.bespotted.mobile";
const DEFAULT_APK = "android/app/build/outputs/apk/release/app-release.apk";

function command(binary, args, options = {}) {
  const result = spawnSync(binary, args, {
    cwd: process.cwd(),
    encoding: "utf8",
    stdio: options.inherit ? "inherit" : "pipe",
  });
  if (result.error) throw result.error;
  if (result.status !== 0 && !options.allowFailure) {
    throw new Error(
      `${binary} ${args.join(" ")} zakończyło się kodem ${result.status}.\n${result.stderr ?? ""}`,
    );
  }
  return `${result.stdout ?? ""}${result.stderr ?? ""}`;
}

function matchingCommandLines(binary, args, predicate) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(binary, args, {
      cwd: process.cwd(),
      stdio: ["ignore", "pipe", "pipe"],
    });
    const matches = [];
    let remainder = "";
    let stderr = "";
    let settled = false;

    const reject = (error) => {
      if (settled) return;
      settled = true;
      rejectPromise(error);
    };
    const consume = (chunk, flush = false) => {
      const lines = `${remainder}${chunk}`.split(/\r?\n/);
      remainder = flush ? "" : (lines.pop() ?? "");
      for (const line of lines) {
        if (predicate(line)) matches.push(line);
      }
    };

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => consume(chunk));
    child.stderr.on("data", (chunk) => {
      stderr = `${stderr}${chunk}`.slice(-16_384);
    });
    child.on("error", reject);
    child.on("close", (status) => {
      if (settled) return;
      consume("", true);
      if (status !== 0) {
        reject(
          new Error(
            `${binary} ${args.join(" ")} zakończyło się kodem ${status}.\n${stderr}`,
          ),
        );
        return;
      }
      settled = true;
      resolvePromise(matches.join("\n"));
    });
  });
}

function optionValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const serialArg = optionValue("--serial") ?? process.env.ANDROID_SERIAL;
const apk = resolve(optionValue("--apk") ?? DEFAULT_APK);
const checkOnly = process.argv.includes("--check-only");
const keepData = process.argv.includes("--keep-data");

try {
  const devices = parseAdbDevices(command("adb", ["devices", "-l"]));
  const device = selectAdbDevice(devices, serialArg);
  const adb = (...args) => command("adb", ["-s", device.serial, ...args]);

  console.log(`Android: ${device.model} (${device.serial})`);

  if (!checkOnly) {
    if (!existsSync(apk)) throw new Error(`Nie znaleziono APK: ${apk}`);
    adb("shell", "am", "force-stop", PACKAGE);
    console.log(`Instaluję świeży APK: ${apk}`);
    command("adb", ["-s", device.serial, "install", "-r", apk], {
      inherit: true,
    });
    if (!keepData) adb("shell", "pm", "clear", PACKAGE);
    adb("logcat", "-c");
    adb("shell", "am", "force-stop", PACKAGE);
    adb(
      "shell",
      "monkey",
      "-p",
      PACKAGE,
      "-c",
      "android.intent.category.LAUNCHER",
      "1",
    );
    await wait(5_000);

    const windowState = adb("shell", "dumpsys", "window", "windows");
    if (!windowState.includes(PACKAGE)) {
      throw new Error("Aplikacja nie pozostała na pierwszym planie po cold starcie.");
    }
  }

  const uiDumpPath = "/sdcard/bespotted-smoke-window.xml";
  adb("shell", "uiautomator", "dump", uiDumpPath);
  const uiDump = adb("shell", "cat", uiDumpPath);
  if (hasAppErrorBoundary(uiDump)) {
    throw new Error("Aplikacja weszła w Error Boundary po cold starcie.");
  }

  const packageUids = parsePackageUids(
    adb("shell", "cmd", "package", "list", "packages", "-U", PACKAGE),
  );
  if (!packageUids.length) {
    throw new Error(`Nie udało się odczytać UID pakietu ${PACKAGE}.`);
  }
  const appLogs = await matchingCommandLines(
    "adb",
    [
      "-s",
      device.serial,
      "logcat",
      "-d",
      `--uid=${packageUids.join(",")}`,
      "-v",
      "uid",
    ],
    (line) => fatalLogLines(line, packageUids).length > 0,
  );
  const systemAnrs = await matchingCommandLines(
    "adb",
    ["-s", device.serial, "logcat", "-d", "-v", "uid"],
    (line) => line.includes(`ANR in ${PACKAGE}`),
  );
  const fatal = fatalLogLines(`${appLogs}\n${systemAnrs}`, packageUids);
  if (fatal.length) {
    throw new Error(`Wykryto błąd krytyczny:\n${fatal.join("\n")}`);
  }

  console.log(
    checkOnly
      ? "Automatyczna bramka smoke: OK (logcat)."
      : "Automatyczna bramka smoke: OK (instalacja/start/logcat).",
  );
  console.log(
    "Ręcznie sprawdź: onboarding, logowanie/tryb gościa, feed, mapę, wpis, odpowiedzi, reakcję, zapis, wyszukiwanie, ustawienia, Wstecz i błędny deep link.",
  );
  console.log("Po przebiegu uruchom: npm run android:smoke:check");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
