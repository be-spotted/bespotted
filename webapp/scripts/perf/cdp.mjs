// Minimal Chrome DevTools Protocol client over Node's built-in WebSocket, so
// the speed measurements need no extra dependency.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

export async function launchChromium(binary, extraFlags = []) {
  if (!binary) throw new Error("Set CHROMIUM to a Chromium binary (see docs/PERFORMANCE.md).");
  const port = await freePort();
  const profile = mkdtempSync(path.join(tmpdir(), "bespotted-perf-"));
  const child = spawn(
    binary,
    [
      "--headless=new",
      "--no-sandbox",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--disable-features=LocalNetworkAccessChecks,MediaRouter,OptimizationHints",
      "--enable-unsafe-swiftshader",
      "--use-angle=swiftshader",
      ...extraFlags,
      ...(process.env.CHROMIUM_EXTRA_FLAGS ? process.env.CHROMIUM_EXTRA_FLAGS.trim().split(/\s+(?=--)/) : []),
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  let targets = null;
  for (let attempt = 0; attempt < 300 && !targets; attempt += 1) {
    await sleep(100);
    targets = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => null);
  }
  if (!targets) throw new Error(`Chromium did not answer on port ${port}`);
  const page = targets.find((target) => target.type === "page");
  const session = await connect(page.webSocketDebuggerUrl);
  return {
    session,
    port,
    close() {
      session.close();
      child.kill("SIGKILL");
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      } catch {}
    },
  };
}

export async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let nextId = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.onmessage = (message) => {
    const data = JSON.parse(message.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) reject(new Error(`${data.error.message} (${data.error.code})`));
      else resolve(data.result);
      return;
    }
    for (const listener of listeners.get(data.method) ?? []) listener(data.params);
  };
  return {
    send(method, params = {}) {
      return new Promise((resolve, reject) => {
        nextId += 1;
        pending.set(nextId, { resolve, reject });
        ws.send(JSON.stringify({ id: nextId, method, params }));
      });
    },
    on(method, listener) {
      if (!listeners.has(method)) listeners.set(method, new Set());
      listeners.get(method).add(listener);
      return () => listeners.get(method).delete(listener);
    },
    async evaluate(expression) {
      const result = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result?.value;
    },
    close() {
      ws.close();
    },
  };
}

// DevTools "Slow 4G" preset and a 4x slower CPU: the mid-phone profile the
// budgets in docs/PERFORMANCE.md are written against.
export const SLOW_4G = { latency: 562.5, downloadThroughput: (1.44 * 1024 * 1024) / 8, uploadThroughput: (675 * 1024) / 8 };
export const VIEWPORTS = {
  phone: { width: 390, height: 844, deviceScaleFactor: 3, mobile: true },
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false },
};

export async function applyProfile(session, { viewport, throttled }) {
  await session.send("Emulation.setDeviceMetricsOverride", VIEWPORTS[viewport]);
  await session.send("Emulation.setTouchEmulationEnabled", { enabled: VIEWPORTS[viewport].mobile });
  await session.send("Emulation.setCPUThrottlingRate", { rate: throttled ? 4 : 1 });
  await session.send("Network.emulateNetworkConditions", {
    offline: false,
    ...(throttled ? SLOW_4G : { latency: 0, downloadThroughput: -1, uploadThroughput: -1 }),
  });
}

const API_HOST = "api.be-spotted.org";
const APP_HOST = "app.be-spotted.org";
const BLOCKED_HOSTS = /(^|\.)posthog\.com$/;

// Production stays read-only: every API write and analytics call is refused in
// the browser. With `webOverride` the app's own files come from a local build.
// `answer(url)` may return a body for an API read in place of the real one.
export async function guardRequests(session, { webOverride, answer } = {}) {
  const patterns = [{ urlPattern: `https://${API_HOST}/*` }, { urlPattern: "https://*.posthog.com/*" }];
  if (webOverride) patterns.push({ urlPattern: `https://${APP_HOST}/*` });
  const blocked = [];
  session.on("Fetch.requestPaused", ({ requestId, request }) => {
    const url = new URL(request.url);
    const write = url.hostname === API_HOST && !["GET", "HEAD", "OPTIONS"].includes(request.method);
    if (write || BLOCKED_HOSTS.test(url.hostname)) {
      blocked.push(`${request.method} ${url.pathname}`);
      void session.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }).catch(() => {});
      return;
    }
    const stood = url.hostname === API_HOST && request.method === "GET" ? answer?.(url) : null;
    if (stood) {
      void stood
        .then((body) =>
          session.send("Fetch.fulfillRequest", {
            requestId,
            responseCode: 200,
            responseHeaders: [
              { name: "content-type", value: "application/json" },
              { name: "access-control-allow-origin", value: `https://${APP_HOST}` },
              { name: "access-control-allow-credentials", value: "true" },
            ],
            body: Buffer.from(JSON.stringify(body)).toString("base64"),
          }),
        )
        .catch(() => session.send("Fetch.failRequest", { requestId, errorReason: "Failed" }).catch(() => {}));
      return;
    }
    if (webOverride && url.hostname === APP_HOST) {
      const file = /\.[a-z0-9]+$/i.test(url.pathname) ? url.pathname : "/index.html";
      void session.send("Fetch.continueRequest", { requestId, url: `${webOverride}${file}` }).catch(() => {});
      return;
    }
    void session.send("Fetch.continueRequest", { requestId }).catch(() => {});
  });
  await session.send("Fetch.enable", { patterns });
  // The app's service worker fetches for itself, past this rerouting: after
  // the first load it would serve production instead of the local build.
  if (webOverride) await session.send("Network.setBypassServiceWorker", { bypass: true });
  return blocked;
}
