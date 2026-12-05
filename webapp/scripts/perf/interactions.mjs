// Measures tap-to-next-paint (Event Timing, the INP input) and tap-to-content
// for the common interactions, plus the API reads each tap starts. See
// docs/PERFORMANCE.md.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { applyProfile, guardRequests, launchChromium, sleep } from "./cdp.mjs";
import { interactionSteps, READY_HELPER } from "./interactionSteps.mjs";
import { PAGE_PROBE } from "./pageProbe.mjs";
import { revokeSession, signInPage } from "./teamSession.mjs";

const { values: args } = parseArgs({
  options: {
    url: { type: "string", default: "https://app.be-spotted.org/" },
    web: { type: "string" },
    viewport: { type: "string", default: "phone,desktop" },
    throttle: { type: "string", default: "on" },
    auth: { type: "string", default: "guest" },
    out: { type: "string", default: "perf-results" },
  },
});

const KEYS = { Escape: 27, Enter: 13 };

async function tap(session, selector, phone) {
  const box = await session.evaluate(`(() => {
    const spec = ${JSON.stringify(selector)};
    const text = spec.startsWith("text=") ? spec.slice(5) : null;
    const pool = text ? document.querySelectorAll("button, a, [role=tab], [role=button]") : document.querySelectorAll(spec);
    const el = [...pool].find((e) => { const r = e.getBoundingClientRect(); const named = !text || e.getAttribute("aria-label") === text || e.innerText.trim() === text; return named && r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; });
    if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 20) };
  })()`);
  if (!box) return false;
  if (phone) {
    const point = [{ x: box.x, y: box.y }];
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point });
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await session.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...box });
    await session.send("Input.dispatchMouseEvent", { type: "mousePressed", ...box, button: "left", clickCount: 1 });
    await session.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...box, button: "left", clickCount: 1 });
  }
  return true;
}

async function press(session, key) {
  const code = KEYS[key] ?? 0;
  const base = { key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code };
  await session.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...base });
  await session.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
}

async function runStep(session, step, phone, apiReads) {
  const before = apiReads.length;
  const t0 = await session.evaluate("performance.now()");
  const ready = session.evaluate(`window.__ready(${JSON.stringify(step.ready)}, 10000)`);
  let acted = true;
  if (step.target) acted = await tap(session, step.target, phone);
  else if (step.key) await press(session, step.key);
  else if (step.type) for (const char of step.type) await session.send("Input.insertText", { text: char });
  const readyAt = await ready;
  await sleep(300);
  const events = await session.evaluate(`window.__perf.events.filter((e) => e.start >= ${t0 - 5})`);
  const worst = events.reduce((max, e) => (e.duration > max.duration ? e : max), { duration: 0 });
  const inputAt = events.length ? Math.min(...events.map((e) => e.start)) : t0;
  await sleep(700);
  return {
    step: step.name,
    acted,
    nextPaintMs: events.length ? Math.round(worst.duration) : null,
    inputDelayMs: events.length ? Math.min(...events.map((e) => e.delay)) : null,
    processingMs: events.length ? events.reduce((sum, e) => sum + e.processing, 0) : null,
    readyMs: acted && readyAt !== null ? Math.max(0, Math.round(readyAt - inputAt)) : null,
    apiReads: apiReads.slice(before).map((url) => url.replace(/^https:\/\/api\.be-spotted\.org/, "").replace(/\?.*/, "?")),
  };
}

async function measure({ viewport, throttled, signedIn }) {
  const browser = await launchChromium(process.env.CHROMIUM);
  const { session } = browser;
  let sessionId = null;
  try {
    for (const domain of ["Page", "Network", "Runtime"]) await session.send(`${domain}.enable`);
    // Taps are measured on the page itself, never on a shell the worker kept.
    await session.send("Network.setBypassServiceWorker", { bypass: true });
    await session.send("Page.addScriptToEvaluateOnNewDocument", { source: `${PAGE_PROBE}\n${READY_HELPER}` });
    await guardRequests(session, { webOverride: args.web });
    const apiReads = [];
    session.on("Network.requestWillBeSent", ({ request }) => {
      if (request.method === "GET" && /api\.be-spotted\.org\/api\//.test(request.url)) apiReads.push(request.url);
    });
    await applyProfile(session, { viewport, throttled: false });
    await session.send("Page.navigate", { url: args.url });
    if (signedIn) sessionId = await signInPage(session);
    await sleep(6000);
    await session.evaluate(`[...document.querySelectorAll("button")].find((b) => /Required only/.test(b.innerText))?.click()`);
    await applyProfile(session, { viewport, throttled });
    await sleep(2000);
    const results = [];
    for (const step of interactionSteps({ viewport, signedIn })) {
      const result = await runStep(session, step, viewport === "phone", apiReads).catch((error) => ({ step: step.name, acted: false, error: error.message, apiReads: [] }));
      results.push(result);
      if (result.error) break;
    }
    return results;
  } finally {
    await revokeSession(sessionId).catch((error) => console.error(`Revoke failed for ${sessionId}: ${error.message}`));
    browser.close();
  }
}

const outDir = path.resolve(args.out);
mkdirSync(outDir, { recursive: true });
const lines = ["| case | step | next paint ms | input delay ms | handlers ms | content ms | API reads |", "| --- | --- | --- | --- | --- | --- | --- |"];
for (const signedIn of args.auth.split(",").map((a) => a === "team")) {
  for (const viewport of args.viewport.split(",")) {
    for (const throttled of args.throttle.split(",").map((t) => t === "on")) {
      const tag = `${signedIn ? "team" : "guest"}-${viewport}-${throttled ? "slow" : "fast"}`;
      const results = await measure({ viewport, throttled, signedIn });
      writeFileSync(path.join(outDir, `interactions-${tag}.json`), JSON.stringify(results, null, 1));
      for (const r of results) {
        const line = `| ${tag} | ${r.step}${r.acted ? "" : " (not found)"} | ${r.nextPaintMs ?? (r.acted ? "<16" : "-")} | ${r.inputDelayMs ?? "-"} | ${r.processingMs ?? "-"} | ${r.readyMs ?? "-"} | ${r.apiReads.join(" ") || "-"} |`;
        lines.push(line);
        console.log(line);
      }
    }
  }
}
writeFileSync(path.join(outDir, "interactions.md"), `${lines.join("\n")}\n`);
