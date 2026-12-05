import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

function fakeBrowser() {
  const listeners = new Map();
  const storage = new Map();
  const session = new Map([["bespotted.analytics.entry", "{}"], ["bespotted.auth.started", "google"]]);
  const sent = [];
  globalThis.window = {
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: (key) => storage.delete(key),
    },
    sessionStorage: {
      getItem: (key) => session.get(key) ?? null,
      setItem: (key, value) => session.set(key, String(value)),
      removeItem: (key) => session.delete(key),
    },
    setTimeout: () => 1,
    clearTimeout: () => {},
    addEventListener: (name, handler) => listeners.set(`window:${name}`, handler),
    removeEventListener: (name) => listeners.delete(`window:${name}`),
  };
  globalThis.document = {
    visibilityState: "visible",
    addEventListener: (name, handler) => listeners.set(`document:${name}`, handler),
    removeEventListener: (name) => listeners.delete(`document:${name}`),
  };
  globalThis.fetch = async (url, init) => {
    sent.push({ url, init, body: JSON.parse(init.body) });
    return { ok: true };
  };
  return { listeners, storage, session, sent };
}

// A computed path, so the root typecheck (Expo config: no DOM, no @shared
// alias) does not follow it into web-only code.
const posthogWeb = new URL("../webapp/src/lib/posthogWeb.ts", import.meta.url).href;
const { createPostHogWebClient, forgetPostHogInstall } = await import(posthogWeb);

test("events go out in one anonymous batch when the page is hidden", () => {
  const browser = fakeBrowser();
  const client = createPostHogWebClient({
    key: "phc_test",
    host: "https://eu.i.posthog.com",
    baseProperties: () => ({ platform: "web", entry_source: "landing" }),
  });
  client.capture("spot_opened", { source: "feed", spot_id: "abc", caption: "secret" });
  client.capture("Bad Event Name");
  client.capture("reply_sent", { body_length: 12 });
  assert.equal(browser.sent.length, 0, "nothing is sent before the flush");

  browser.listeners.get("window:pagehide")();
  assert.equal(browser.sent.length, 1);
  const [request] = browser.sent;
  assert.equal(request.url, "https://eu.i.posthog.com/batch/");
  assert.equal(request.init.credentials, "omit");
  assert.equal(request.init.keepalive, true);
  assert.equal(request.body.api_key, "phc_test");
  assert.deepEqual(
    request.body.batch.map((item) => item.event),
    ["spot_opened", "reply_sent"],
  );
  const [opened, replied] = request.body.batch;
  assert.equal(opened.properties.source, "feed");
  assert.equal(opened.properties.entry_source, "landing");
  assert.equal(opened.properties.spot_id, undefined, "ids are dropped");
  assert.equal(opened.properties.caption, undefined, "content is dropped");
  assert.equal(opened.properties.$process_person_profile, false);
  assert.equal(opened.properties.$geoip_disable, true);
  assert.equal(replied.properties.body_length, 12);
  assert.equal(opened.distinct_id, replied.distinct_id);
  assert.match(opened.distinct_id, /^[0-9a-f-]{32,36}$/);
});

test("a shut down client sends nothing and a withdrawal forgets the install", () => {
  const browser = fakeBrowser();
  const client = createPostHogWebClient({
    key: "phc_test",
    host: "https://eu.i.posthog.com",
    baseProperties: () => ({}),
  });
  assert.equal(browser.storage.size, 1, "the install id exists after opt-in");
  client.capture("app_opened");
  client.shutdown();
  client.capture("app_opened");
  assert.equal(browser.listeners.has("window:pagehide"), false);
  assert.equal(browser.sent.length, 0);
  forgetPostHogInstall();
  assert.equal(browser.storage.size, 0);
  assert.equal(browser.session.size, 0, "the visit labels and sign-in marker go too");
});

const webErrors = new URL("../webapp/src/lib/webErrors.ts", import.meta.url).href;
const { listenForWebErrors, reportWebError } = await import(webErrors);

function crash(message) {
  const error = new TypeError(message);
  error.stack = [
    `TypeError: ${message}`,
    "    at openSheet (https://app.example/assets/index-abc.js?v=1:3:120)",
    "    at https://cdn.example/lib.js:9:4",
  ].join("\n");
  return error;
}

test("a crash goes out at once with its type and frames, never its message", () => {
  const browser = fakeBrowser();
  globalThis.window.location = { origin: "https://app.example" };
  const client = createPostHogWebClient({
    key: "phc_test",
    host: "https://eu.i.posthog.com",
    baseProperties: () => ({ platform: "web", entry_source: "landing" }),
  });
  client.captureException(crash("cannot read caption of anna@example.com"), "onerror");
  assert.equal(browser.sent.length, 1, "sent without waiting for a flush");
  const [event] = browser.sent[0].body.batch;
  assert.equal(event.event, "$exception");
  assert.equal(event.properties.platform, "web");
  assert.equal(event.properties.$process_person_profile, false);
  assert.equal(event.properties.$geoip_disable, true);
  const [exception] = event.properties.$exception_list;
  assert.equal(exception.type, "TypeError");
  assert.equal(exception.value, "TypeError (details redacted)");
  assert.deepEqual(exception.mechanism, { handled: false, synthetic: false, type: "onerror" });
  assert.deepEqual(
    exception.stacktrace.frames.map((frame) => [frame.filename, frame.function, frame.lineno, frame.in_app]),
    [
      ["https://cdn.example/lib.js", "anonymous", 9, false],
      ["https://app.example/assets/index-abc.js", "openSheet", 3, true],
    ],
    "oldest frame first, query strings dropped",
  );
  assert.doesNotMatch(JSON.stringify(browser.sent), /anna|caption/);
});

test("a crash loop sends each error once and at most ten per page", () => {
  const browser = fakeBrowser();
  globalThis.window.location = { origin: "https://app.example" };
  const client = createPostHogWebClient({ key: "phc_test", host: "https://eu.i.posthog.com", baseProperties: () => ({}) });
  for (let round = 0; round < 3; round += 1) client.captureException(crash("same"), "onerror");
  assert.equal(browser.sent.length, 1);
  for (let index = 0; index < 20; index += 1) client.captureException(new Error(`error ${index}`), "onerror");
  assert.equal(browser.sent.length, 10);
  client.shutdown();
  client.captureException(new Error("after shutdown"), "onerror");
  assert.equal(browser.sent.length, 10);
});

test("window errors, rejections and caught React errors reach the client only while it listens", () => {
  const browser = fakeBrowser();
  const seen = [];
  const stop = listenForWebErrors((error, mechanism) => seen.push([String(error), mechanism]));
  browser.listeners.get("window:error")({ error: null, message: "Script error." });
  browser.listeners.get("window:error")({ error: new Error("boom") });
  browser.listeners.get("window:unhandledrejection")({ reason: "offline" });
  reportWebError(new Error("render"), "react");
  assert.deepEqual(seen, [
    ["Error: boom", "onerror"],
    ["offline", "onunhandledrejection"],
    ["Error: render", "react"],
  ]);
  stop();
  assert.equal(browser.listeners.has("window:error"), false);
  assert.equal(browser.listeners.has("window:unhandledrejection"), false);
  reportWebError(new Error("later"), "react");
  assert.equal(seen.length, 3);
});
