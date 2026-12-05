// Real Back presses on the phone layout, made the way Chrome's Back button
// makes them: the extension in back-extension/ calls chrome.tabs.goBack, which
// skips the entries the history manipulation intervention marked and sends no
// input to the page (a key press would count as a user activation). Layers
// open only through real touch taps. Prints one line per scenario.
//   node scripts/perf/backPresses.mjs --web http://127.0.0.1:4195
// Without --web it checks production.
import path from "node:path";
import { parseArgs } from "node:util";

import { applyProfile, connect, guardRequests, launchChromium, sleep } from "./cdp.mjs";
import { tap, tapAt } from "./input.mjs";

const { values: args } = parseArgs({
  options: {
    url: { type: "string", default: "https://app.be-spotted.org/" },
    web: { type: "string" },
    only: { type: "string" },
  },
});

const EXTENSION = path.join(path.dirname(new URL(import.meta.url).pathname), "back-extension");
const BEFORE = "data:text/html,<title>before</title>the page before the app";

// What is shown. `left` is the page before the app.
const VIEW = `(() => {
  const shown = (selector) => [...document.querySelectorAll(selector)].some((e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight;
  });
  if (location.protocol === "data:") return "left";
  const layers = [];
  if (shown(".feed-map-button")) layers.push("list");
  if (shown('[aria-label="Back to posts"]')) layers.push("hub");
  if (shown(".detail-sheet .detail-body")) layers.push("post");
  if (shown(".profile-sheet")) layers.push("profile");
  if (shown(".search-input")) layers.push("search");
  if (shown(".photo-viewer")) layers.push("photo");
  if (shown(".sign-in-prompt")) layers.push("prompt");
  if (shown("[role=menu]")) layers.push("menu");
  return layers.length ? layers.join("+") : shown(".feed-card-open") ? "map" : "?";
})()`;

async function waitFor(session, expression, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await session.evaluate(expression).catch(() => false)) return true;
    await sleep(150);
  }
  return false;
}

async function extensionWorker(port) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const targets = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json());
    const worker = targets.find((t) => t.type === "service_worker" && t.url.startsWith("chrome-extension://"));
    // An attached DevTools session keeps the worker alive.
    if (worker) return connect(worker.webSocketDebuggerUrl);
    await sleep(100);
  }
  throw new Error("The back extension did not start");
}

const scenarios = (spotId) => ({
  "list, post, Back, Back": ["list", "tap .post-row .post-body", "back", "back", "back"],
  "list, post, profile, Back x3": [
    "list",
    'tap .post-row:has([aria-label^="View profile"]) .post-body',
    'tap .detail-sheet [aria-label^="View profile"]',
    "back",
    "back",
    "back",
    "back",
  ],
  "hub, Back": ["tap .place-hub-button", "back", "back"],
  "search, Back": ["tap text=Search", "back", "back"],
  "post, sign-in prompt, Back x2": ["tap .feed-card-open", 'tap .detail-sheet [aria-label="Thanks"]', "back", "back", "back"],
  "list, post, photo, Back x3": [
    "list",
    "tap .post-row:has(.media-press) .post-body",
    "tap .detail-sheet .media-press",
    "back",
    "back",
    "back",
    "back",
  ],
  "post, more menu, Back x2": ["tap .feed-card-open", 'tap .detail-sheet [aria-label="More"]', "back", "back", "back"],
  "list, post, header back, Back": ["list", "tap .post-row .post-body", 'tap .detail-sheet [aria-label="Back"]', "back", "back"],
  "list, post, Escape, Back": ["list", "tap .post-row .post-body", "escape", "back", "back"],
  "list, post, Back, Forward, Back": ["list", "tap .post-row .post-body", "back", "forward", "back", "back"],
  "list, post, reload, Back": ["list", "tap .post-row .post-body", "reload", "back"],
  "link to a post, tap, Back": spotId ? [`open /spots/${spotId}`, "tap .detail-sheet .detail-body", "back", "back"] : null,
  "link to a post, tap, reload, Back": spotId
    ? [`open /spots/${spotId}`, "tap .detail-sheet .detail-body", "reload", "back", "back"]
    : null,
});

async function act(session, worker, step) {
  if (step === "back") await worker.evaluate("goBack()");
  // With no entry ahead, Forward does nothing, as the button would.
  else if (step === "forward") await worker.evaluate("goForward()").catch(() => {});
  else if (step === "reload") await session.send("Page.reload");
  else if (step === "escape") {
    const key = { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 };
    await session.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...key });
    await session.send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
  } else if (step === "list") {
    // The handle bar at the top edge of the puller; the feed names cover its middle.
    const point = await session.evaluate(`(() => {
      const r = document.querySelector(".feed-puller")?.getBoundingClientRect();
      return r && r.height ? { x: r.left + r.width / 2, y: r.top + 6 } : null;
    })()`);
    if (!point) return false;
    await tapAt(session, point, true);
  } else if (!(await tap(session, step.slice(4), true))) return false;
  await sleep(step === "reload" ? 6000 : 1500);
  return true;
}

async function load(session, url) {
  await session.send("Page.navigate", { url: BEFORE });
  await sleep(300);
  await session.send("Page.navigate", { url });
  await waitFor(session, "!!document.querySelector('.feed-card-open, .detail-sheet .detail-body')", 30000);
  await sleep(1500);
  // First-visit dialogs cover the card row; the analytics choice is kept.
  for (const label of ["Not now", "Without analytics"]) {
    if (await tap(session, `text=${label}`, true)) await sleep(600);
  }
}

const browser = await launchChromium(process.env.CHROMIUM, [
  `--load-extension=${EXTENSION}`,
  `--disable-extensions-except=${EXTENSION}`,
]);
const { session } = browser;
try {
  for (const domain of ["Page", "Network", "Runtime"]) await session.send(`${domain}.enable`);
  await session.send("Network.setBypassServiceWorker", { bypass: true });
  await guardRequests(session, { webOverride: args.web });
  await applyProfile(session, { viewport: "phone", throttled: false });
  const worker = await extensionWorker(browser.port);
  await load(session, args.url);
  const spotId = await session.evaluate("document.querySelector('[data-spot-id]')?.dataset.spotId ?? null");
  let failed = 0;
  for (const [name, steps] of Object.entries(scenarios(spotId))) {
    if (!steps || (args.only && !name.includes(args.only))) continue;
    await load(session, args.url);
    const trail = [await session.evaluate(VIEW)];
    for (const step of steps) {
      if (step.startsWith("open ")) {
        await load(session, new URL(step.slice(5), args.url).href);
        trail.push(await session.evaluate(VIEW));
        continue;
      }
      if (trail.at(-1) === "left") break;
      if (!(await act(session, worker, step))) {
        trail.push(`(no ${step})`);
        break;
      }
      trail.push(await session.evaluate(VIEW));
    }
    // The app is left only by the last Back, pressed on the map.
    const ok = trail.at(-1) === "left" && trail.at(-2) === "map" && !trail.slice(0, -1).includes("left");
    if (!ok) failed += 1;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name.padEnd(34)} ${trail.join(" > ")}`);
  }
  process.exitCode = failed ? 1 : 0;
} finally {
  browser.close();
}
