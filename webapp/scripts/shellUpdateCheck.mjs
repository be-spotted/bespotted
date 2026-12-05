// Checks the service worker's release path in a real browser: two releases
// built in demo mode (no sign-in, no API), served on localhost the way
// production serves them, and the old release's files deleted on deploy.
//   CHROMIUM=... node scripts/shellUpdateCheck.mjs
import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, symlinkSync, unlinkSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "vite";

import { launchChromium, sleep } from "./perf/cdp.mjs";

const webRoot = path.resolve(import.meta.dirname, "..");
const work = mkdtempSync(path.join(tmpdir(), "bespotted-shell-check-"));
const current = path.join(work, "current");
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
};

async function buildRelease(name, env = {}) {
  const outDir = path.join(work, `build-${name}`);
  // A release-specific setting changes the bundle, so each release gets new
  // file names, as a real deploy does.
  Object.assign(process.env, {
    VITE_CLERK_PUBLISHABLE_KEY: "",
    BESPOTTED_SHELL_CACHE: "",
    VITE_PLACE_SEARCH_URL: `https://photon.komoot.io/api?release=${name}`,
    ...env,
  });
  await build({ root: webRoot, logLevel: "error", build: { outDir, emptyOutDir: true } });
  return outDir;
}

function deploy(outDir, name) {
  const target = path.join(work, `release-${name}`);
  cpSync(outDir, target, { recursive: true });
  try {
    unlinkSync(current);
  } catch {}
  symlinkSync(target, current);
  return target;
}

async function freePort() {
  return new Promise((resolve) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

const builds = {
  A: await buildRelease("A"),
  B: await buildRelease("B"),
  C: await buildRelease("C"),
  K: await buildRelease("K", { BESPOTTED_SHELL_CACHE: "off" }),
};
let live = deploy(builds.A, "A");
const port = await freePort();
const server = spawn(process.execPath, [path.join(webRoot, "scripts/perf/serveDist.mjs"), current, String(port)], { stdio: "ignore" });
await sleep(500);
const origin = `http://localhost:${port}`;
const browser = await launchChromium(process.env.CHROMIUM);
const { session } = browser;
const missing = [];
try {
  for (const domain of ["Page", "Network", "Runtime"]) await session.send(`${domain}.enable`);
  session.on("Network.responseReceived", ({ response }) => {
    if (response.url.startsWith(origin) && response.status >= 400) missing.push(`${response.status} ${response.url}`);
  });
  const entry = () => session.evaluate(`document.querySelector('script[type="module"]')?.getAttribute("src") ?? ""`);
  const releaseCaches = () => session.evaluate(`caches.keys().then((keys) => keys.filter((key) => key.startsWith("bespotted-release-")))`);
  const booted = () => session.evaluate(`document.querySelector(".map-screen") !== null`);
  const waitFor = async (test, timeoutMs = 30000) => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if (await test().catch(() => false)) return true;
      await sleep(250);
    }
    return false;
  };
  const controlled = () => session.evaluate("navigator.serviceWorker.controller !== null");
  const visit = async ({ hard = false } = {}) => {
    missing.length = 0;
    if (hard) await session.send("Page.reload", { ignoreCache: true });
    else await session.send("Page.navigate", { url: `${origin}/` });
    await sleep(300);
    await waitFor(booted, 20000);
    return entry();
  };
  const entryOf = (name) => (src) => src.includes("index-") && src === entries[name];
  const entries = {};

  entries.A = await visit();
  check("release A boots from the network", await booted(), entries.A);
  check("the worker stores release A", await waitFor(async () => (await releaseCaches()).length === 1));
  check("the worker controls the page", await waitFor(controlled));

  const old = live;
  live = deploy(builds.B, "B");
  rmSync(old, { recursive: true, force: true });
  const second = await visit();
  check("the load right after the release runs the stored release A", entryOf("A")(second), second);
  check("release A boots although the server dropped its files", (await booted()) && missing.length === 0, missing.join(", "));
  check("the worker stores release B meanwhile", await waitFor(async () => (await releaseCaches()).some((key) => !key.includes(entries.A))));

  entries.B = await visit();
  check("the next load runs release B", entries.B !== entries.A && (await booted()), entries.B);

  deploy(builds.C, "C");
  entries.C = await visit({ hard: true });
  check("a hard reload gets release C from the network", entries.C !== entries.B && (await booted()), entries.C);
  check("the page reports release C and the worker stores it", await waitFor(async () => (await releaseCaches()).some((key) => key.includes(entries.C))));
  const afterHard = await visit();
  check("the next load stays on release C, never back to B", afterHard === entries.C, afterHard);

  live = deploy(builds.K, "K");
  await visit();
  check("the kill switch empties the shell caches", await waitFor(async () => (await releaseCaches()).length === 0));
  const afterKill = await visit();
  check("after the kill switch the network answers", afterKill !== entries.B && (await booted()), afterKill);
} finally {
  browser.close();
  server.kill();
  rmSync(work, { recursive: true, force: true });
}
const failed = results.filter((result) => !result.ok).length;
console.log(failed ? `${failed} check(s) failed` : "all checks passed");
process.exit(failed ? 1 : 0);
