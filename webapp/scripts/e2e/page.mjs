// One fresh browser per scenario, so no scenario sees another's storage.
// Every helper waits for a condition and throws with the screen's text.
import { launchChromium, sleep, VIEWPORTS } from "../perf/cdp.mjs";
import { locate, tapAt } from "../perf/input.mjs";
import { guardNetwork } from "./network.mjs";

const STEP_TIMEOUT_MS = 15_000;
const POLL_MS = 100;

// A person's phone here speaks Polish, and the copy the checks read is Polish.
const LANGUAGE = "pl-PL";
const PHONE_AGENT =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

const RETAP_MS = 3000;

export class StepError extends Error {}

// The point to tap, once it is the same in three looks in a row.
async function restingPoint(session, selector, deadline) {
  let last = null;
  let same = 0;
  while (Date.now() < deadline) {
    const point = await locate(session, selector).catch(() => null);
    same = point && last && point.x === last.x && point.y === last.y ? same + 1 : 0;
    if (same === 2) return point;
    last = point;
    await sleep(POLL_MS);
  }
  return null;
}

const quote = (value) => JSON.stringify(value);

export async function openPage({ origin, userAgent = PHONE_AGENT, routes }) {
  const browser = await launchChromium(process.env.CHROMIUM, [`--lang=${LANGUAGE}`]);
  const { session } = browser;
  for (const domain of ["Page", "Network", "Runtime"]) await session.send(`${domain}.enable`);
  await session.send("Emulation.setDeviceMetricsOverride", VIEWPORTS.phone);
  await session.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await session.send("Emulation.setUserAgentOverride", { userAgent, acceptLanguage: LANGUAGE, platform: "Linux armv81" });
  // The worker fetches for itself, past the guard below. The release path it
  // owns has its own browser check (scripts/shellUpdateCheck.mjs).
  await session.send("Network.setBypassServiceWorker", { bypass: true });
  const network = await guardNetwork(session, { origin, routes });

  const evaluate = (expression) => session.evaluate(expression);
  const screen = async () => {
    const state = await evaluate(
      `({ address: location.href, text: document.body ? document.body.innerText.replace(/\\n{2,}/g, "\\n").trim() : "" })`,
    ).catch((error) => ({ address: "unknown", text: `(page not readable: ${error.message})` }));
    return `address: ${state.address}\non screen:\n${state.text.slice(0, 1500) || "(nothing)"}`;
  };
  const fail = async (what) => {
    throw new StepError(`${what}\n${await screen()}`);
  };
  const waitFor = async (what, expression, timeoutMs = STEP_TIMEOUT_MS) => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const value = await evaluate(expression).catch(() => null);
      if (value) return value;
      await sleep(POLL_MS);
    }
    return fail(`Waited ${timeoutMs / 1000} s for: ${what}`);
  };
  const visibleText = (text) => `[...document.querySelectorAll("body *")].some((el) => {
    if (![...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.includes(${quote(text)}))) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
  })`;

  return {
    session,
    network,
    evaluate,
    screen,
    fail,
    waitFor,
    async goto(path) {
      const { errorText } = await session.send("Page.navigate", { url: `${origin}${path}` });
      if (errorText) await fail(`Could not open ${path}: ${errorText}`);
    },
    // Resolves once the reloaded document is the one on screen.
    async reload() {
      await evaluate("window.__beforeReload = true");
      await session.send("Page.reload");
      await waitFor("the page to load again", "window.__beforeReload !== true && document.readyState === 'complete'");
    },
    // A button or link found by its label or its text, as a person reads it.
    control: (label) =>
      evaluate(`(() => {
        const label = ${quote(label)};
        const el = [...document.querySelectorAll("button, a")].find(
          (e) => e.getAttribute("aria-label") === label || e.innerText.trim() === label,
        );
        return el ? { href: el.getAttribute("href"), disabled: el.disabled === true } : null;
      })()`),
    textShown: visibleText,
    textGone: (text) => `!(${visibleText(text)})`,
    hasText: (text) => evaluate(visibleText(text)),
    waitForText: (text, timeoutMs) => waitFor(`the text "${text}"`, visibleText(text), timeoutMs),
    // Holds for a moment with the text absent: what "never shown" can mean in a test.
    async staysWithoutText(text, holdMs = 1500) {
      const end = Date.now() + holdMs;
      while (Date.now() < end) {
        if (await evaluate(visibleText(text))) await fail(`"${text}" is on screen and should not be`);
        await sleep(POLL_MS);
      }
    },
    async staysWithText(text, holdMs = 1000) {
      const end = Date.now() + holdMs;
      while (Date.now() < end) {
        if (!(await evaluate(visibleText(text)))) await fail(`"${text}" left the screen and should stay`);
        await sleep(POLL_MS);
      }
    },
    // "text=Label" finds a button, link or tab by its label or its text.
    // `effect` is what the tap must bring: `{ what, expression }`. A sheet
    // that slides (the composer moves up when its field takes focus) can
    // carry a button away from under a tap, so the tap waits until the
    // target rests and is repeated until the effect shows. The effect must
    // not hold before the tap.
    async tap(selector, effect = null, timeoutMs = STEP_TIMEOUT_MS) {
      const end = Date.now() + timeoutMs;
      const holds = () => (effect ? evaluate(effect.expression).catch(() => null) : null);
      let taps = 0;
      while (Date.now() < end) {
        const point = await restingPoint(session, selector, Math.min(end, Date.now() + RETAP_MS));
        if (point) {
          await tapAt(session, point, true);
          taps += 1;
          if (!effect) return;
        }
        const retapAt = Math.min(end, Date.now() + RETAP_MS);
        while (taps && Date.now() < retapAt) {
          if (await holds()) return;
          await sleep(POLL_MS);
        }
      }
      await fail(taps ? `Tapped ${selector} ${taps} time(s) and never saw: ${effect.what}` : `Nothing to tap for: ${selector}`);
    },
    async type(selector, text) {
      await this.tap(selector, { what: `focus in ${selector}`, expression: `document.activeElement?.matches(${quote(selector)})` });
      await session.send("Input.insertText", { text });
    },
    close: () => browser.close(),
  };
}
