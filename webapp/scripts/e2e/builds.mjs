// Two builds of the web app, made the way a release is (vite build), and
// served the way production serves them (perf/serveDist.mjs):
// - guest: with a Clerk key, so the sign-in gate runs. Clerk, the API, the
//   map tiles and PostHog live on names that do not resolve; network.mjs
//   answers for them.
// - demo: no Clerk key, the app's demo mode. An account without a backend.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { build } from "vite";

import { sleep } from "../perf/cdp.mjs";

const webRoot = path.resolve(import.meta.dirname, "../..");

export const HOSTS = {
  api: "api.e2e.invalid",
  clerk: "clerk.e2e.invalid",
  posthog: "posthog.e2e.invalid",
  search: "search.e2e.invalid",
  tiles: "tiles.openfreemap.org",
};

// A PostHog key in both builds: without one the consent card can never show,
// and "a guest does not see it" would pass for the wrong reason.
const SHARED_ENV = {
  BESPOTTED_SHELL_CACHE: "",
  VITE_API_URL: `https://${HOSTS.api}`,
  VITE_TILE_BASE_URL: `https://${HOSTS.api}/tiles`,
  VITE_PLACE_SEARCH_URL: `https://${HOSTS.search}/api`,
  VITE_POSTHOG_API_KEY: "phc_e2e",
  VITE_POSTHOG_HOST: `https://${HOSTS.posthog}`,
};

const BUILD_ENV = {
  guest: { ...SHARED_ENV, VITE_CLERK_PUBLISHABLE_KEY: `pk_test_${btoa(`${HOSTS.clerk}$`)}` },
  demo: { ...SHARED_ENV, VITE_CLERK_PUBLISHABLE_KEY: "" },
};

/** Builds into `<dir>/<name>`. With `reuse`, a build already there is kept. */
export async function buildApp(name, dir, { reuse = false } = {}) {
  const outDir = path.join(dir, name);
  if (reuse && existsSync(path.join(outDir, "index.html"))) return outDir;
  Object.assign(process.env, BUILD_ENV[name]);
  await build({ root: webRoot, logLevel: "error", build: { outDir, emptyOutDir: true } });
  return outDir;
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

export async function serve(outDir) {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(webRoot, "scripts/perf/serveDist.mjs"), outDir, String(port)], { stdio: "ignore" });
  const origin = `http://localhost:${port}`;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await fetch(`${origin}/`).then((response) => response.ok).catch(() => false)) {
      return { origin, stop: () => child.kill() };
    }
    await sleep(100);
  }
  child.kill();
  throw new Error(`The local server for ${outDir} did not start`);
}
