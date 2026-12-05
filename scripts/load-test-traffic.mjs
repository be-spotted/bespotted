import http from "node:http";
import { readFileSync } from "node:fs";

// Requests per minute of one active session. Notification polling is the real
// 45 s client interval; the rest is an estimate to replace with beta telemetry.
export const MIX = [
  ["feed", 1.0], ["hubs", 0.5], ["notifications", 1.33], ["spot", 1.0], ["replies", 1.0],
  ["profile", 0.25], ["like", 0.2], ["save", 0.05], ["follow", 0.01], ["reply", 0.02], ["post", 0.005],
];

// Private messages. The intervals are the client's: the badge comes with the
// notification poll (GET /api/inbox), the list every 15 s while it is open, and
// two requests every 5 s while a chat is open. `chatPct` is the share of session time spent in
// messages (an estimate): a fifth of it in the list, the rest in an open chat that
// sends one message a minute and marks one incoming message a minute as read.
// After each of those two the client asks again for the badge, the chat and the
// page. Time in messages is time not spent browsing, so everything except the
// notification poll shrinks by the same share.
export const CONVERSATIONS_PER_USER = 8;
export function sessionMix(chatPct) {
  if (chatPct === null) return MIX;
  const share = chatPct / 100;
  const inList = share * 0.2;
  const inChat = share * 0.8;
  const browsing = MIX.map(([kind, rate]) => [kind, kind === "notifications" ? rate : rate * (1 - share)]);
  return [...browsing, ["unread", 2 * inChat], ["conversations", 4 * inList], ["chat", 14 * inChat],
    ["thread", 14 * inChat], ["message", inChat], ["read", inChat]];
}
export const mixRpm = (mix) => mix.reduce((sum, [, rate]) => sum + rate, 0);

const pick = (max) => Math.floor(Math.random() * max);
const pad = (value, length) => String(value).padStart(length, "0");
export const user = (index) => `user-${pad(index, 6)}`;

export function cpuTicks() {
  const parts = readFileSync("/proc/stat", "utf8").split("\n")[0].trim().split(/\s+/).slice(1).map(Number);
  return { idle: parts[3] + parts[4], total: parts.reduce((sum, value) => sum + value, 0) };
}

function percentile(sorted, fraction) {
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)] : null;
}

function summarize(items, seconds) {
  const latencies = items.map((item) => item.ms).sort((a, b) => a - b);
  const statuses = {};
  for (const item of items) statuses[item.status] = (statuses[item.status] || 0) + 1;
  const errors = items.filter((item) => item.status === 0 || item.status >= 500).length;
  const round = (value) => (value === null ? null : Math.round(value * 10) / 10);
  return {
    count: items.length, rps: round(items.length / seconds), errorPct: round(items.length ? (errors * 100) / items.length : 0),
    p50: round(percentile(latencies, 0.5)), p95: round(percentile(latencies, 0.95)), p99: round(percentile(latencies, 0.99)),
    mbps: round(items.reduce((sum, item) => sum + item.bytes, 0) * 8 / seconds / 1e6), statuses,
  };
}

/**
 * The request mix and the open-loop stage runner. `usage` returns cgroup counters
 * of the stack containers, or an empty object when the stack is on another host.
 */
export function createTraffic({ api, spots, users, runId, usage, texts = [], mix = MIX }) {
  let unique = 0;
  // A real post, made unique so duplicate-submit protection does not answer instead.
  const text = () => `${texts.length ? texts[pick(texts.length)] : "Spotkanie przy kampusie"} ${runId}-${unique++}`;
  const wroclawSpot = () => {
    for (;;) {
      const gs = 4 + 16 * pick(Math.floor((spots - 4) / 16));
      if (gs % 10 !== 0) return `spot-${pad(gs, 7)}`;
    }
  };

  function requestFor(kind, tokens) {
    const me = pick(tokens.length);
    const token = tokens[me];
    // The seed gives every token user conversations with the next users in line.
    const partner = 1 + pick(CONVERSATIONS_PER_USER);
    const conversation = `dm-${pad(me + 1, 6)}-${partner}`;
    const lat = (51.1079 + (Math.random() - 0.5) * 0.09).toFixed(4);
    const lng = (17.0385 + (Math.random() - 0.5) * 0.14).toFixed(4);
    const get = (url) => ({ method: "GET", url, token });
    const json = (url, body) => ({ method: "POST", url, token, body: body ? JSON.stringify(body) : undefined, type: "application/json" });
    switch (kind) {
      case "feed": return get(`/api/spots?lat=${lat}&lng=${lng}&radiusKm=55&limit=80`);
      case "hubs": return get(`/api/hubs?lat=${lat}&lng=${lng}&radiusKm=55&limit=14`);
      case "notifications": return get("/api/inbox?limit=50&includeOperator=true&includeModeration=true&includeAccount=true&includeReplies=true&includeEventReminders=true");
      case "spot": return get(`/api/spots/${wroclawSpot()}`);
      case "replies": return get(`/api/spots/${wroclawSpot()}/replies`);
      case "profile": return get(`/api/users/${user(1 + pick(users))}`);
      case "like": return json(`/api/spots/${wroclawSpot()}/like`);
      case "save": return json(`/api/spots/${wroclawSpot()}/save`);
      case "follow": return json(`/api/users/${user(1 + pick(users))}/follow`);
      case "reply": return json(`/api/spots/${wroclawSpot()}/replies`, { body: text(), authorName: "Test" });
      case "unread": return get("/api/messages/unread");
      case "conversations": return get("/api/messages/conversations");
      case "chat": return get(`/api/messages/with/${user(1 + ((me + partner) % tokens.length))}`);
      case "thread": return get(`/api/messages/conversations/${conversation}/messages`);
      case "read": return json(`/api/messages/conversations/${conversation}/read`);
      case "message": return json("/api/messages", { recipientId: user(1 + ((me + partner) % tokens.length)), body: text() });
      case "tile": return { method: "GET", url: `/tiles/openfreemap/planet/load/14/${pick(9000)}/${pick(9000)}.pbf` };
      default: {
        const boundary = `load${runId}${unique++}`;
        const fields = { latitude: lat, longitude: lng, caption: text(), topics: "kawa", author_name: "Test", ttl_hours: "24", visibility: "public" };
        const body = Object.entries(fields).map(([key, value]) => `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`).join("") + `--${boundary}--\r\n`;
        return { method: "POST", url: "/api/spots", token, body, type: `multipart/form-data; boundary=${boundary}` };
      }
    }
  }

  // `only` sends every request as one kind, at the rate the full mix would have.
  function nextRequest(tokens, only) {
    if (only) return () => ({ kind: only, request: requestFor(only, tokens) });
    const total = mixRpm(mix);
    const weighted = mix.map(([kind, rpm]) => [kind, rpm / total]);
    return () => {
      let roll = Math.random();
      for (const [kind, share] of weighted) {
        roll -= share;
        if (roll <= 0) return { kind, request: requestFor(kind, tokens) };
      }
      return { kind: "feed", request: requestFor("feed", tokens) };
    };
  }

  async function runStage(label, rate, next, seconds) {
    const agent = new http.Agent({ keepAlive: true, maxSockets: 2048 });
    const results = [];
    const pending = new Set();
    const peaks = {};
    const cpuBefore = cpuTicks();
    const started = performance.now();
    const usageAtStart = usage();
    const generatorAtStart = process.cpuUsage();
    let previousUsage = usageAtStart;
    let previousAt = started;
    const sampler = setInterval(() => {
      const current = usage();
      const now = performance.now();
      for (const [key, value] of Object.entries(current)) {
        const cpu = Math.round((value.cpuUsec - previousUsage[key].cpuUsec) / ((now - previousAt) * 10));
        if (!peaks[key] || cpu > peaks[key].cpu) peaks[key] = { cpu, memMiB: Math.round(value.memBytes / 2 ** 20) };
      }
      previousUsage = current;
      previousAt = now;
    }, 5_000);
    const fire = () => {
      const { kind, request } = next();
      const begin = performance.now();
      const headers = { "accept-encoding": "gzip" };
      if (request.token) headers.authorization = `Bearer ${request.token}`;
      if (request.type) headers["content-type"] = request.type;
      if (request.body) headers["content-length"] = Buffer.byteLength(request.body);
      const task = new Promise((resolve) => {
        const outgoing = http.request(`${api}${request.url}`, { method: request.method, agent, headers, timeout: 20_000 }, (response) => {
          let bytes = 0;
          response.on("data", (chunk) => { bytes += chunk.length; });
          response.on("end", () => resolve({ kind, status: response.statusCode, bytes, ms: performance.now() - begin }));
          response.on("error", () => resolve({ kind, status: 0, bytes, ms: performance.now() - begin }));
        });
        outgoing.on("timeout", () => outgoing.destroy(new Error("timeout")));
        outgoing.on("error", () => resolve({ kind, status: 0, bytes: 0, ms: performance.now() - begin }));
        outgoing.end(request.body);
      }).then((result) => { results.push(result); pending.delete(task); });
      pending.add(task);
    };
    let due = started;
    await new Promise((resolve) => {
      const tick = () => {
        const now = performance.now();
        if (now - started >= seconds * 1000) return resolve();
        while (due <= now) {
          fire();
          due += (-Math.log(1 - Math.random()) / rate) * 1000;
        }
        setTimeout(tick, 2);
      };
      tick();
    });
    clearInterval(sampler);
    await Promise.all([...pending]);
    agent.destroy();
    const cpuAfter = cpuTicks();
    const wall = (performance.now() - started) / 1000;
    const byKind = {};
    for (const item of results) (byKind[item.kind] ||= []).push(item);
    const routes = Object.fromEntries(Object.entries(byKind).map(([kind, items]) => [kind, summarize(items, wall)]));
    const all = summarize(results, wall);
    const usageAtEnd = usage();
    const generatorUsage = process.cpuUsage(generatorAtStart);
    for (const key of Object.keys(usageAtEnd)) {
      (peaks[key] ||= {}).avgCpu = Math.round((usageAtEnd[key].cpuUsec - usageAtStart[key].cpuUsec) / (wall * 1e4));
    }
    peaks.generator = { avgCpu: Math.round((generatorUsage.user + generatorUsage.system) / (wall * 1e4)) };
    const hostBusyPct = Math.round((1 - (cpuAfter.idle - cpuBefore.idle) / (cpuAfter.total - cpuBefore.total)) * 100);
    const passed = all.errorPct < 1 && all.p95 < 500 && all.p99 < 2000 && all.rps >= rate * 0.9;
    console.log(`${new Date().toISOString().slice(11, 19)} ${label.padEnd(14)} offered ${rate.toFixed(1).padStart(6)} rps  got ${String(all.rps).padStart(6)}  p50 ${all.p50}  p95 ${all.p95}  p99 ${all.p99} ms  err ${all.errorPct}%  ${all.mbps} Mb/s  host ${hostBusyPct}%  avg api ${peaks.api?.avgCpu}% db ${peaks.db?.avgCpu}% guard ${peaks.guard?.avgCpu}% generator ${peaks.generator?.avgCpu}%  peak api ${peaks.api?.cpu}% db ${peaks.db?.cpu}% guard ${peaks.guard?.cpu}%  ${passed ? "PASS" : "FAIL"}`);
    for (const [kind, summary] of Object.entries(routes)) {
      console.log(`  ${kind.padEnd(14)} ${String(summary.rps).padStart(6)} rps  p50 ${summary.p50}  p95 ${summary.p95}  p99 ${summary.p99}  err ${summary.errorPct}%  ${JSON.stringify(summary.statuses)}`);
    }
    return { label, offeredRps: rate, passed, hostBusyPct, peaks, ...all, routes };
  }

  return { requestFor, nextRequest, runStage };
}
