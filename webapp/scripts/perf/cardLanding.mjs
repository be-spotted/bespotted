// How long the phone map shows a hole where it lands after a card swipe moved
// it to the next post. Each run starts with an empty cache, swipes the card
// row and prints, per swipe, how long the base map had a tile with nothing to
// draw while it moved and after it landed.
//   node scripts/perf/cardLanding.mjs --web http://127.0.0.1:4195 --throttle on --dwell 1500
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { applyProfile, guardRequests, launchChromium, sleep, SLOW_4G } from "./cdp.mjs";
import { swipe } from "./input.mjs";

const { values: args } = parseArgs({
  options: {
    url: { type: "string", default: "https://app.be-spotted.org/" },
    web: { type: "string" },
    swipes: { type: "string", default: "8" },
    // How long the person looks at a card before the next swipe.
    dwell: { type: "string", default: "1500" },
    // "on": slow 4G and a 4x slower CPU. "cpu": only the CPU, so tiles come at once.
    throttle: { type: "string", default: "on" },
    // A folder for a screenshot 0.6 s after each swipe.
    shots: { type: "string" },
  },
});
const throttled = args.throttle === "on";
const CAMERA_KEY = "bespotted.map.camera.v1";
const START = { center: [17.03, 51.11], zoom: 11.5 };
// Production has few posts and most sit close together, where a swipe needs
// no new tile. The feed's posts are moved onto a grid over the city, about
// 4 km apart, so swipes land on tiles the map has not shown.
const GRID = Array.from({ length: 16 }, (_, index) => ({
  longitude: 16.92 + (index % 4) * 0.06,
  latitude: 51.06 + ((index * 3) % 4) * 0.035 + Math.floor(index / 4) * 0.002,
}));
let feed = null;
const spreadFeed = (url) => {
  if (url.pathname !== "/api/public/spots") return null;
  // Asked for a radius that holds enough posts to fill the grid.
  const wide = new URL(url);
  wide.searchParams.set("radiusKm", "400");
  wide.searchParams.delete("hideOfficial");
  feed ??= fetch(wide, { headers: { origin: "https://app.be-spotted.org" } })
    .then((response) => response.json())
    .then((spots) => spots.slice(0, GRID.length).map((spot, index) => ({ ...spot, ...GRID[index] })));
  return feed;
};

// maplibre asks for tiles from its workers, which the page's own network
// settings do not reach: every worker gets the throttle too.
async function throttleWorkers(port) {
  const targets = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json());
  const ws = new WebSocket(targets.find((target) => target.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let id = 0;
  const send = (method, params, sessionId) => ws.send(JSON.stringify({ id: (id += 1), method, params, sessionId }));
  ws.onmessage = (message) => {
    const { method, params } = JSON.parse(message.data);
    if (method !== "Target.attachedToTarget") return;
    send("Network.enable", {}, params.sessionId);
    send("Network.emulateNetworkConditions", { offline: false, ...SLOW_4G }, params.sessionId);
    send("Runtime.runIfWaitingForDebugger", {}, params.sessionId);
  };
  send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  return () => ws.close();
}

// The map is not on `window`: it is found through the React tree above its element.
const PROBE = `(() => {
  const isMap = (value) => value && typeof value.areTilesLoaded === "function" && typeof value.flyTo === "function";
  const findMap = () => {
    let node = document.querySelector(".maplibregl-map");
    let fiber = null;
    while (node && !fiber) {
      const key = Object.keys(node).find((name) => name.startsWith("__reactFiber$"));
      fiber = key ? node[key] : null;
      node = node.parentElement;
    }
    for (; fiber; fiber = fiber.return) {
      let hook = fiber.memoizedState;
      for (let i = 0; hook && typeof hook === "object" && i < 300; i += 1, hook = hook.next) {
        const value = hook.memoizedState;
        for (const found of [value, value?.current, value?.current?.map, value?.map]) if (isMap(found)) return found;
      }
    }
    return null;
  };
  const map = findMap();
  if (!map) return false;
  const land = (window.__land = { map, moves: [] });
  let move = null;
  map.on("movestart", () => {
    move = { start: performance.now(), end: null, holeMoving: 0, holeLanded: 0, last: performance.now() };
    land.moves.push(move);
  });
  map.on("moveend", () => {
    if (move) move.end = performance.now();
  });
  // A hole in the base map: a tile on screen with nothing to draw yet. Pin
  // tiles are left out, they redraw whenever the feed reloads.
  const hole = () => {
    try {
      return Object.values(map.style.tileManagers).some(
        (manager) => manager.getSource().type === "vector" && manager._inViewTiles.getAllTiles().some((tile) => !tile.hasData()),
      );
    } catch {
      return false;
    }
  };
  const frame = (now) => {
    if (move && hole()) {
      if (move.end === null) move.holeMoving += now - move.last;
      else move.holeLanded = now - move.end;
    }
    if (move) move.last = now;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return true;
})()`;

const SETTLED = `(() => { const { map } = window.__land; try { return !map.isMoving() && map.areTilesLoaded(); } catch { return false; } })()`;

async function settle(session, limitMs = 60000) {
  const until = Date.now() + limitMs;
  let calm = 0;
  while (Date.now() < until && calm < 3) {
    await sleep(200);
    calm = (await session.evaluate(SETTLED)) ? calm + 1 : 0;
  }
}

const browser = await launchChromium(process.env.CHROMIUM);
const { session } = browser;
try {
  for (const domain of ["Page", "Network", "Runtime"]) await session.send(`${domain}.enable`);
  await guardRequests(session, { webOverride: args.web, answer: spreadFeed });
  await applyProfile(session, { viewport: "phone", throttled });
  if (args.throttle === "cpu") await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await session.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `localStorage.setItem(${JSON.stringify(CAMERA_KEY)}, ${JSON.stringify(JSON.stringify(START))})`,
  });
  const stopThrottling = throttled ? await throttleWorkers(browser.port) : () => undefined;
  await session.send("Page.navigate", { url: args.url });
  for (let attempt = 0; attempt < 300; attempt += 1) {
    await sleep(200);
    await session.evaluate(`[...document.querySelectorAll("button")].find((b) => /Required only/.test(b.innerText))?.click()`);
    if ((await session.evaluate(`!!document.querySelector(".feed-card-open")`)) && (await session.evaluate(PROBE))) break;
  }
  await settle(session);
  await sleep(Number(args.dwell));
  const rows = [];
  for (let index = 0; index < Number(args.swipes); index += 1) {
    const before = await session.evaluate("window.__land.moves.length");
    await swipe(session, ".feed-cards");
    await sleep(600);
    if (args.shots) {
      const shot = await session.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(`${args.shots}/swipe-${index + 1}.png`, Buffer.from(shot.data, "base64"));
    }
    await sleep(400);
    await settle(session);
    const moves = await session.evaluate(`window.__land.moves.slice(${before}).map(({ start, end, holeMoving, holeLanded }) => ({ start, end, holeMoving, holeLanded }))`);
    rows.push({
      swipe: index + 1,
      zoom: Math.round((await session.evaluate("window.__land.map.getZoom()")) * 10) / 10,
      moveMs: Math.round(moves.reduce((sum, move) => sum + ((move.end ?? move.start) - move.start), 0)),
      holeWhileMovingMs: Math.round(moves.reduce((sum, move) => sum + move.holeMoving, 0)),
      holeAfterLandingMs: Math.round(Math.max(0, ...moves.map((move) => move.holeLanded))),
    });
    await sleep(Number(args.dwell));
  }
  stopThrottling();
  console.table(rows);
  const landed = rows.map((row) => row.holeAfterLandingMs).sort((a, b) => a - b);
  console.log(`hole after landing: median ${landed[Math.floor(landed.length / 2)]} ms, worst ${landed.at(-1)} ms`);
} finally {
  browser.close();
}
