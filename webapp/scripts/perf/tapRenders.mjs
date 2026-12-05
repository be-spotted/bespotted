// Tap to next paint, tap to content, and how much React renders for each
// tap on the map screen (steps in tapSteps.mjs). Runs the sequence several
// times on fresh pages and prints medians. See docs/PERFORMANCE.md.
//   node scripts/perf/tapRenders.mjs --web https://127.0.0.1:4195 --viewport phone
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { hostMapping, median } from "./bootRun.mjs";
import { applyProfile, guardRequests, launchChromium, sleep } from "./cdp.mjs";
import { press, swipe, tap, tapAt } from "./input.mjs";
import { READY_HELPER } from "./interactionSteps.mjs";
import { PAGE_PROBE } from "./pageProbe.mjs";
import { FIND_PIN, RENDER_PROBE } from "./renderProbe.mjs";
import { tapSteps } from "./tapSteps.mjs";

const { values: args } = parseArgs({
  options: {
    url: { type: "string", default: "https://app.be-spotted.org/" },
    web: { type: "string" },
    viewport: { type: "string", default: "phone,desktop" },
    throttle: { type: "string", default: "on" },
    runs: { type: "string", default: "3" },
    out: { type: "string", default: "perf-results" },
  },
});

const renders = () => "({ ...window.__renders })";

async function act(session, step, phone) {
  if (step.swipe) return swipe(session, step.swipe);
  if (step.key) {
    await press(session, step.key);
    return true;
  }
  if (step.target === "pin") {
    const point = await session.evaluate(FIND_PIN);
    if (!point) return false;
    await tapAt(session, point, phone);
    return true;
  }
  return tap(session, step.target, phone);
}

async function runStep(session, step, phone) {
  const t0 = await session.evaluate("performance.now()");
  const before = await session.evaluate(renders());
  const ready = step.ready ? session.evaluate(`window.__ready(${JSON.stringify(step.ready)}, 8000)`) : null;
  const acted = await act(session, step, phone);
  const readyAt = ready ? await ready : null;
  await sleep(step.swipe ? 2000 : 400);
  const after = await session.evaluate(renders());
  const events = await session.evaluate(`window.__perf.events.filter((e) => e.start >= ${t0 - 5})`);
  const worst = events.reduce((max, e) => Math.max(max, e.duration), 0);
  const inputAt = events.length ? Math.min(...events.map((e) => e.start)) : t0;
  await sleep(step.settle ?? 600);
  return {
    step: step.name,
    acted,
    nextPaintMs: acted && events.length ? Math.round(worst) : acted && !step.swipe ? 16 : null,
    handlersMs: events.length ? events.reduce((sum, e) => sum + e.processing, 0) : null,
    readyMs: acted && readyAt !== null ? Math.max(0, Math.round(readyAt - inputAt)) : null,
    commits: after.commits - before.commits,
    components: after.components - before.components,
  };
}

async function sequence({ viewport, throttled }) {
  const mapping = hostMapping(args.web);
  const browser = await launchChromium(process.env.CHROMIUM, mapping ?? []);
  const { session } = browser;
  try {
    for (const domain of ["Page", "Network", "Runtime"]) await session.send(`${domain}.enable`);
    // Taps are measured on the page itself, never on a shell the worker kept.
    await session.send("Network.setBypassServiceWorker", { bypass: true });
    await session.send("Page.addScriptToEvaluateOnNewDocument", { source: `${RENDER_PROBE}\n${PAGE_PROBE}\n${READY_HELPER}` });
    await guardRequests(session, { webOverride: mapping ? undefined : args.web });
    await applyProfile(session, { viewport, throttled: false });
    await session.send("Page.navigate", { url: args.url });
    await sleep(8000);
    await session.evaluate(`[...document.querySelectorAll("button")].find((b) => /Required only/.test(b.innerText))?.click()`);
    await applyProfile(session, { viewport, throttled });
    await sleep(3000);
    const results = [];
    for (const step of tapSteps(viewport)) results.push(await runStep(session, step, viewport === "phone"));
    return results;
  } finally {
    browser.close();
  }
}

const outDir = path.resolve(args.out);
mkdirSync(outDir, { recursive: true });
const lines = ["| case | step | next paint ms | handlers ms | content ms | commits | components |", "| --- | --- | --- | --- | --- | --- | --- |"];
for (const viewport of args.viewport.split(",")) {
  for (const throttled of args.throttle.split(",").map((value) => value === "on")) {
    const tag = `${viewport}-${throttled ? "slow" : "fast"}`;
    const runs = [];
    for (let run = 0; run < Number(args.runs); run += 1) runs.push(await sequence({ viewport, throttled }));
    writeFileSync(path.join(outDir, `taps-${tag}.json`), JSON.stringify(runs, null, 1));
    for (const [index, { step }] of runs[0].entries()) {
      const of = (key) => median(runs.map((run) => run[index]?.[key]));
      const missed = runs.filter((run) => !run[index]?.acted).length;
      const line = `| ${tag} | ${step}${missed ? ` (not reached in ${missed})` : ""} | ${of("nextPaintMs") ?? "-"} | ${of("handlersMs") ?? "-"} | ${of("readyMs") ?? "-"} | ${of("commits") ?? "-"} | ${of("components") ?? "-"} |`;
      lines.push(line);
      console.log(line);
    }
  }
}
writeFileSync(path.join(outDir, "taps.md"), `${lines.join("\n")}\n`);
