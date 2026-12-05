import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

class FakeEventSource {
  static CLOSED = 2;
  static last = null;
  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.listeners = {};
    this.closed = false;
    FakeEventSource.last = this;
  }
  addEventListener(type, listener) {
    (this.listeners[type] ??= []).push(listener);
  }
  emit(type, data) {
    for (const listener of this.listeners[type] ?? []) listener({ type, data });
  }
  close() {
    this.closed = true;
    this.readyState = FakeEventSource.CLOSED;
  }
}

globalThis.EventSource = FakeEventSource;
const { browserLiveFeed, openEventSourceStream } = await import(
  new URL("../webapp/src/features/map/controller/liveEventSource.ts", import.meta.url).href
);

function handlers() {
  const seen = [];
  return {
    seen,
    onOpen: () => seen.push("open"),
    onEvent: (event) => seen.push(event),
    onInterrupt: () => seen.push("interrupt"),
    onEnd: (end) => seen.push(`end:${end}`),
  };
}

test("the browser stream hands the sync its events, breaks and refusals", () => {
  const h = handlers();
  const close = openEventSourceStream("https://api.test/api/live/spots", h);
  const source = FakeEventSource.last;
  assert.equal(source.url, "https://api.test/api/live/spots");
  source.onopen();
  source.emit("spots", '{"places":[]}');
  source.emit("resync", "{}");
  source.emit("message", "ignored");
  source.onerror();
  assert.deepEqual(h.seen, ["open", { event: "spots", data: '{"places":[]}' }, { event: "resync", data: "{}" }, "interrupt"]);
  assert.equal(source.closed, false, "a dropped stream is retried by the browser");
  source.readyState = FakeEventSource.CLOSED;
  source.onerror();
  assert.deepEqual(h.seen.slice(-2), ["interrupt", "end:refused"]);
  assert.equal(source.closed, true);
  close();
});

test("a hidden tab holds reloads and resumes them when it is seen again", () => {
  const listeners = new Map();
  globalThis.document = {
    hidden: false,
    addEventListener: (type, listener) => listeners.set(type, listener),
    removeEventListener: (type) => listeners.delete(type),
  };
  const calls = [];
  const sync = { start: () => calls.push("start"), resume: () => calls.push("resume"), stop: () => calls.push("stop") };
  const platform = browserLiveFeed("https://api.test/api/live/spots");
  const unwatch = platform.watch(sync);
  assert.deepEqual(calls, ["start"]);
  document.hidden = true;
  assert.equal(platform.held(), true);
  listeners.get("visibilitychange")();
  assert.deepEqual(calls, ["start"], "going out of sight resumes nothing");
  document.hidden = false;
  listeners.get("visibilitychange")();
  assert.deepEqual(calls, ["start", "resume"]);
  unwatch();
  assert.equal(listeners.size, 0);
  delete globalThis.document;
});

test("both clients follow the live stream through the shared hook", () => {
  const web = read("webapp/src/features/map/controller/useLiveSpots.ts");
  const native = read("src/features/map/feed/useLiveSpots.ts");
  const shared = read("src/features/map/feed/useLiveFeed.ts");
  assert.match(shared, /createLiveSpotsSync\(/);
  assert.match(web, /from "@shared\/features\/map\/feed\/useLiveFeed"/);
  assert.match(native, /from "\.\/useLiveFeed"/);
  for (const wrapper of [web, native]) {
    assert.match(wrapper, /useLiveFeed\(/);
    assert.doesNotMatch(wrapper, /setTimeout|createLiveSpotsSync|liveChangeMatters/, "a wrapper never schedules reloads itself");
  }
  assert.doesNotMatch(shared, /EventSource|document\.|AppState|react-native/);
});
