// Layout shift of warm loads on a phone, at the campus view and at the
// country view (docs/UI_GUIDELINES.md "Loading: paint once": zero after the
// first paint). One cold load fills the cache, then each warm load starts on
// the stored camera. Prints the shift total and the moved nodes per load.
//   node scripts/perf/warmShift.mjs --web http://127.0.0.1:4195 --runs 3 --throttle on
import { parseArgs } from "node:util";

import { applyProfile, guardRequests, launchChromium, sleep } from "./cdp.mjs";

const { values: args } = parseArgs({
  options: {
    url: { type: "string", default: "https://app.be-spotted.org/" },
    web: { type: "string" },
    runs: { type: "string", default: "3" },
    throttle: { type: "string", default: "on" },
  },
});

const CAMERA_KEY = "bespotted.map.camera.v1";
const VIEWS = {
  campus: { center: [17.06, 51.109], zoom: 15 },
  country: { center: [19.4, 52.1], zoom: 5 },
};

const SHIFT_PROBE = `(() => {
  const shifts = (window.__shifts = []);
  const box = (r) => [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)].join(",");
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.hadRecentInput) continue;
      const nodes = (e.sources || []).map((s) => {
        const n = s.node;
        const name = n && n.nodeType === 1 ? n.tagName.toLowerCase() + "." + String(n.className).split(" ")[0] : "?";
        return name + " " + box(s.previousRect) + " > " + box(s.currentRect);
      });
      shifts.push({ t: Math.round(e.startTime), v: Math.round(e.value * 10000) / 10000, nodes });
    }
  }).observe({ type: "layout-shift", buffered: true });
})();`;

const browser = await launchChromium(process.env.CHROMIUM);
const { session } = browser;
try {
  for (const domain of ["Page", "Network", "Runtime"]) await session.send(`${domain}.enable`);
  await session.send("Page.addScriptToEvaluateOnNewDocument", { source: SHIFT_PROBE });
  await guardRequests(session, { webOverride: args.web });
  await applyProfile(session, { viewport: "phone", throttled: args.throttle === "on" });
  await session.send("Page.navigate", { url: args.url });
  await sleep(20000);
  const totals = {};
  for (let run = 0; run < Number(args.runs); run += 1) {
    for (const [view, camera] of Object.entries(VIEWS)) {
      if (camera) await session.evaluate(`localStorage.setItem(${JSON.stringify(CAMERA_KEY)}, ${JSON.stringify(JSON.stringify(camera))})`);
      await session.send("Page.navigate", { url: args.url });
      await sleep(args.throttle === "on" ? 15000 : 7000);
      const shifts = await session.evaluate("window.__shifts");
      const total = Math.round(shifts.reduce((sum, s) => sum + s.v, 0) * 1000) / 1000;
      (totals[view] ??= []).push(total);
      console.log(`${view} run ${run + 1}: cls ${total}`);
      for (const shift of shifts) console.log(`  ${shift.t}ms ${shift.v} ${shift.nodes.join(" | ")}`);
    }
  }
  for (const [view, values] of Object.entries(totals)) console.log(`${view}: ${values.join(", ")}`);
} finally {
  browser.close();
}
