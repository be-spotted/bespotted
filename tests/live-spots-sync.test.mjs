import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { createSseParser, openLiveSpotStream } = await import("../src/features/map/feed/liveSpotStream.ts");
const { createLiveSpotsSync } = await import("../src/features/map/feed/liveSpotsSync.ts");

test("the parser joins events split across pieces and skips pings", () => {
  const events = [];
  const push = createSseParser((event) => events.push(event));
  push(": ping\n\nevent: spo");
  push('ts\ndata: {"places":[[51.11,17.06]]}\r');
  push("\n\r\nevent: resync\ndata: {}\n");
  assert.deepEqual(events, [{ event: "spots", data: '{"places":[[51.11,17.06]]}' }]);
  push("\n");
  assert.deepEqual(events.at(-1), { event: "resync", data: "{}" });
  push("data: a\ndata: b\n\n");
  assert.deepEqual(events.at(-1), { event: "message", data: "a\nb" });
});

function fakeRequest() {
  const request = {
    readyState: 0,
    status: 0,
    responseText: "",
    aborts: 0,
    headers: {},
    contentType: "text/event-stream",
    onreadystatechange: null,
    onprogress: null,
    onloadend: null,
    open(method, url) {
      this.url = url;
      this.readyState = 1;
    },
    setRequestHeader(name, value) {
      this.headers[name] = value;
    },
    send() {},
    getResponseHeader(name) {
      return name.toLowerCase() === "content-type" ? this.contentType : null;
    },
    abort() {
      this.aborts += 1;
    },
    respond(status) {
      this.status = status;
      this.readyState = 2;
      this.onreadystatechange?.();
    },
    receive(text) {
      this.responseText += text;
      this.readyState = 3;
      this.onreadystatechange?.();
      this.onprogress?.();
    },
    finish() {
      this.readyState = 4;
      this.onreadystatechange?.();
      this.onloadend?.();
    },
  };
  return request;
}

function streamLog() {
  const log = [];
  return {
    log,
    handlers: {
      onOpen: () => log.push("open"),
      onEvent: (event) => log.push(event),
      onEnd: (end) => log.push(`end:${end}`),
    },
  };
}

function open(request, options = {}) {
  const { log, handlers } = streamLog();
  let clock = 0;
  const close = openLiveSpotStream("https://api.test/api/live/spots", handlers, {
    createRequest: () => request,
    now: () => clock,
    ...options,
  });
  return { log, close, later: (ms) => (clock += ms) };
}

test("the stream reads only new text and reports a dropped stream once", () => {
  const request = fakeRequest();
  const { log, later } = open(request);
  assert.equal(request.headers.Accept, "text/event-stream");
  request.respond(200);
  request.receive("event: resync\ndata: {}\n\n");
  request.receive(":\n\n");
  later(60_000);
  request.finish();
  request.finish();
  assert.deepEqual(log, ["open", { event: "resync", data: "{}" }, "end:dropped"]);
});

test("a stream the server refuses never opens", () => {
  const request = fakeRequest();
  const { log } = open(request);
  request.respond(429);
  request.finish();
  assert.deepEqual(log, ["end:refused"]);
  assert.ok(request.aborts > 0);
});

test("a 200 that is not an event stream, or one that ends at once, counts as refused", () => {
  const portal = fakeRequest();
  portal.contentType = "text/html";
  const first = open(portal);
  portal.respond(200);
  assert.deepEqual(first.log, ["end:refused"]);

  const shortLived = fakeRequest();
  const second = open(shortLived);
  shortLived.respond(200);
  second.later(2_000);
  shortLived.finish();
  assert.deepEqual(second.log, ["open", "end:refused"]);
});

test("closing the stream aborts it without reporting an end", () => {
  const request = fakeRequest();
  const { log, close } = open(request);
  request.respond(200);
  close();
  request.receive("event: resync\ndata: {}\n\n");
  assert.deepEqual(log, ["open"]);
  assert.equal(request.aborts, 1);
});

test("a stream closed before its headers is aborted again a moment later", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const request = fakeRequest();
  const { close } = open(request);
  close();
  assert.equal(request.aborts, 1);
  t.mock.timers.tick(1_000);
  assert.equal(request.aborts, 2);
});

test("a stream that goes silent is closed as dropped", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const request = fakeRequest();
  const { log } = open(request);
  request.respond(200);
  t.mock.timers.tick(40_000);
  request.receive(":\n\n");
  t.mock.timers.tick(40_000);
  assert.deepEqual(log, ["open"]);
  t.mock.timers.tick(10_000);
  assert.deepEqual(log, ["open", "end:dropped"]);
});

test("a request that never gets its headers is closed as refused", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const request = fakeRequest();
  const { log } = open(request);
  t.mock.timers.tick(50_000);
  assert.deepEqual(log, ["end:refused"]);
});

test("a long-lived stream starts over before its body grows too large", () => {
  const request = fakeRequest();
  const { log } = open(request);
  request.respond(200);
  request.receive(":".repeat(600 * 1024) + "\n\n");
  assert.deepEqual(log, ["open", "end:dropped"]);
});

function harness({ matters = true, paged = false, reloadAnswers = [], held } = {}) {
  let clock = 1_000_000;
  const timers = [];
  const streams = [];
  const reloads = [];
  const sync = createLiveSpotsSync({
    openStream: (handlers) => {
      const stream = { handlers, closed: false };
      streams.push(stream);
      return () => {
        stream.closed = true;
      };
    },
    reload: () => {
      reloads.push(clock);
      return Promise.resolve(reloadAnswers.shift());
    },
    matters: () => matters,
    paged: () => paged,
    held,
    now: () => clock,
    random: () => 0.5,
    setTimer: (run, ms) => {
      const timer = { run, at: clock + ms, done: false };
      timers.push(timer);
      return timer;
    },
    clearTimer: (timer) => {
      if (timer) timer.done = true;
    },
  });
  const advance = async (ms) => {
    const until = clock + ms;
    for (;;) {
      const next = timers.filter((t) => !t.done && t.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      clock = next.at;
      next.done = true;
      next.run();
      await Promise.resolve();
      await Promise.resolve();
    }
    clock = until;
  };
  const spots = (stream = streams.at(-1)) =>
    stream.handlers.onEvent({ event: "spots", data: '{"places":[[51.11,17.06]]}' });
  return { sync, streams, reloads, advance, spots, now: () => clock };
}

test("a burst of changes nearby is one quiet reload after a short settle", async () => {
  const h = harness();
  h.sync.start();
  h.streams[0].handlers.onOpen();
  h.spots();
  h.spots();
  await h.advance(2_000);
  assert.equal(h.reloads.length, 0);
  await h.advance(1_000);
  assert.equal(h.reloads.length, 1);
});

test("reloads keep at least 8 s apart", async () => {
  const h = harness();
  h.sync.start();
  h.spots();
  await h.advance(3_000);
  h.spots();
  await h.advance(5_000);
  assert.equal(h.reloads.length, 1);
  await h.advance(3_000);
  assert.equal(h.reloads.length, 2);
  assert.ok(h.reloads[1] - h.reloads[0] >= 8_000);
});

test("changes far away, or a list paged past the first page, reload nothing", async () => {
  const far = harness({ matters: false });
  far.sync.start();
  far.spots();
  await far.advance(30_000);
  assert.equal(far.reloads.length, 0);

  const long = harness({ paged: true });
  long.sync.start();
  long.spots();
  await long.advance(30_000);
  assert.equal(long.reloads.length, 0);
});

test("a quiet reload that gave way to the user's load is tried again", async () => {
  const h = harness({ reloadAnswers: [false, true] });
  h.sync.start();
  h.spots();
  await h.advance(20_000);
  assert.equal(h.reloads.length, 2);
});

test("a dropped stream reopens soon and reloads once it is back", async () => {
  const h = harness();
  h.sync.start();
  h.streams[0].handlers.onOpen();
  h.streams[0].handlers.onEnd("dropped");
  await h.advance(4_000);
  assert.equal(h.streams.length, 2);
  h.streams[1].handlers.onOpen();
  await h.advance(20_000);
  assert.equal(h.reloads.length, 1);
});

test("a refused stream waits 30 to 90 s before it tries again", async () => {
  const h = harness();
  h.sync.start();
  h.streams[0].handlers.onEnd("refused");
  await h.advance(29_000);
  assert.equal(h.streams.length, 1);
  await h.advance(32_000);
  assert.equal(h.streams.length, 2);
});

test("a resync event or an unreadable change reloads within 15 s", async () => {
  const h = harness({ matters: false });
  h.sync.start();
  h.streams[0].handlers.onEvent({ event: "resync", data: "{}" });
  await h.advance(16_500);
  assert.equal(h.reloads.length, 1);
  h.streams[0].handlers.onEvent({ event: "spots", data: "not json" });
  await h.advance(16_500);
  assert.equal(h.reloads.length, 2);
});

test("in the background the stream is closed; back in front it reopens and reloads once", async () => {
  const h = harness();
  h.sync.start();
  h.spots();
  h.sync.stop();
  assert.equal(h.streams[0].closed, true);
  h.streams[0].handlers.onEnd("dropped");
  await h.advance(120_000);
  assert.equal(h.reloads.length, 0);
  assert.equal(h.streams.length, 1);

  h.sync.start(true);
  assert.equal(h.streams.length, 2);
  await h.advance(5_000);
  assert.equal(h.reloads.length, 1);
});

test("a hidden map keeps its stream and reloads once it is seen again", async () => {
  let hidden = true;
  const h = harness({ held: () => hidden });
  h.sync.start();
  h.spots();
  h.spots();
  await h.advance(60_000);
  assert.equal(h.reloads.length, 0);
  assert.equal(h.streams[0].closed, false);
  h.sync.resume();
  await h.advance(3_000);
  assert.equal(h.reloads.length, 0, "still hidden: the reload waits again");
  hidden = false;
  h.sync.resume();
  await h.advance(3_000);
  assert.equal(h.reloads.length, 1);
  h.sync.resume();
  await h.advance(30_000);
  assert.equal(h.reloads.length, 1, "nothing was missed since");
});

test("a stream its transport reopens by itself reloads once it is back", async () => {
  const h = harness();
  h.sync.start();
  h.streams[0].handlers.onOpen();
  h.streams[0].handlers.onInterrupt();
  await h.advance(20_000);
  assert.equal(h.reloads.length, 0);
  assert.equal(h.streams.length, 1, "no second stream: the transport retries");
  h.streams[0].handlers.onOpen();
  await h.advance(20_000);
  assert.equal(h.reloads.length, 1);
});
