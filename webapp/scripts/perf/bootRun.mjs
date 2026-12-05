// One measured browser per case: cold loads (empty cache and storage) and
// warm loads (second visit), with the waterfall of each.
import { writeFileSync } from "node:fs";

import { applyProfile, guardRequests, launchChromium, sleep } from "./cdp.mjs";
import { recordNetwork, summarizeWaterfall } from "./network.mjs";
import { PAGE_PROBE, READ_PROBE } from "./pageProbe.mjs";
import { revokeSession, signInPage } from "./teamSession.mjs";

const APP_ORIGIN = "https://app.be-spotted.org";
const SETTLE_TIMEOUT_MS = 45000;

export const METRIC_COLUMNS = ["fcp", "splashGone", "skeleton", "feedRow", "mapPin", "lcp", "tbtToFeed", "longestTask", "cls"];
export const NETWORK_COLUMNS = ["wireKb", "scriptKb", "clerkJsStart", "clerkClientEnd", "firstApiStart"];

async function load(session, url) {
  // Leaving the page first cancels the previous load's late downloads (feed
  // photos), which would otherwise share the throttled link with this one.
  await session.send("Page.navigate", { url: "about:blank" });
  await sleep(1000);
  const network = recordNetwork(session);
  const started = Date.now();
  await session.send("Page.navigate", { url });
  let metrics = null;
  while (Date.now() - started < SETTLE_TIMEOUT_MS) {
    await sleep(500);
    metrics = await session.evaluate(READ_PROBE).catch(() => null);
    if (metrics?.feedRow > 0 && (metrics.mapPin > 0 || metrics.mapCanvas === null)) break;
  }
  await sleep(1500);
  metrics = (await session.evaluate(READ_PROBE).catch(() => null)) ?? metrics;
  const waterfall = network.stop();
  return { metrics, network: summarizeWaterfall(waterfall), waterfall };
}

// A returning visitor comes back after the first visit's service worker has
// stored the release; builds without one return at once.
async function shellStored(session) {
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    const state = await session
      .evaluate(`(async () => {
        const registration = await navigator.serviceWorker?.getRegistration();
        if (!registration) return "none";
        const keys = await caches.keys();
        return keys.some((key) => key.startsWith("bespotted-release-")) ? "stored" : "waiting";
      })()`)
      .catch(() => "none");
    if (state !== "waiting") return;
    await sleep(250);
  }
}

async function clearForColdLoad(session, signedIn) {
  await session.send("Network.clearBrowserCache");
  const storageTypes = signedIn ? "local_storage,indexeddb,cache_storage,service_workers" : "all";
  await session.send("Storage.clearDataForOrigin", { origin: APP_ORIGIN, storageTypes });
  if (!signedIn) await session.send("Network.clearBrowserCookies");
}

export function median(values) {
  const list = values.filter((v) => typeof v === "number" && v >= 0).sort((a, b) => a - b);
  return list.length ? list[Math.floor(list.length / 2)] : null;
}

export const caseTag = ({ viewport, throttled, signedIn }) =>
  `${signedIn ? "team" : "guest"}-${viewport}-${throttled ? "slow" : "fast"}`;

// A local HTTPS build (serveDist.mjs with SERVE_TLS_*) stands in for the
// app's host itself, so its service worker runs; a plain HTTP build replaces
// the app's files request by request, without a service worker.
// PERF_TLS_SPKI (the certificate's key hash) makes Chromium trust the local
// certificate, so the HTTP cache works as it does in production.
export function hostMapping(web) {
  const port = /^https:\/\/127\.0\.0\.1:(\d+)$/.exec(web ?? "")?.[1];
  if (!port) return null;
  if (!process.env.PERF_TLS_SPKI) throw new Error("A local HTTPS build needs PERF_TLS_SPKI (see docs/PERFORMANCE.md).");
  return [`--host-resolver-rules=MAP app.be-spotted.org:443 127.0.0.1:${port}`, `--ignore-certificate-errors-spki-list=${process.env.PERF_TLS_SPKI}`];
}

export async function measureCase({ url, web, viewport, throttled, signedIn, runs, outFile }) {
  const mapping = hostMapping(web);
  const browser = await launchChromium(process.env.CHROMIUM, mapping ?? []);
  const { session } = browser;
  let sessionId = null;
  const results = { cold: [], warm: [] };
  try {
    for (const domain of ["Page", "Network", "Runtime"]) await session.send(`${domain}.enable`);
    await session.send("Page.addScriptToEvaluateOnNewDocument", { source: PAGE_PROBE });
    const blocked = await guardRequests(session, { webOverride: mapping ? undefined : web });
    if (signedIn) {
      await session.send("Page.navigate", { url });
      sessionId = await signInPage(session);
    }
    await applyProfile(session, { viewport, throttled });
    for (let run = 0; run < runs; run += 1) {
      await clearForColdLoad(session, signedIn);
      results.cold.push(await load(session, url));
      await shellStored(session);
      results.warm.push(await load(session, url));
    }
    if (outFile) writeFileSync(outFile, JSON.stringify({ tag: caseTag({ viewport, throttled, signedIn }), web, blocked, results }, null, 1));
    return results;
  } finally {
    await revokeSession(sessionId).catch((error) => console.error(`Revoke failed for ${sessionId}: ${error.message}`));
    browser.close();
  }
}

export function summarize(loads) {
  const row = {};
  for (const key of METRIC_COLUMNS) row[key] = median(loads.map((r) => r.metrics?.[key]));
  for (const key of NETWORK_COLUMNS) row[key] = median(loads.map((r) => r.network[key]));
  return row;
}

export function markdownTable(header, rows) {
  return [`| ${header.join(" | ")} |`, `|${header.map(() => " --- ").join("|")}|`]
    .concat(rows.map((row) => `| ${header.map((key) => row[key] ?? "-").join(" | ")} |`))
    .join("\n");
}

