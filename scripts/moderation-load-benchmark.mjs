#!/usr/bin/env node

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(`Usage: node scripts/moderation-load-benchmark.mjs

Sends labelled posts and replies at growing rates to a kept load-test stack and
reports what the moderation chain did with them and how long each write took.
Start the stack first:

  LOAD_ROLE=stack LOAD_KEEP=1 LOAD_API_ENV_FILE=judge.env \\
    node scripts/server-mixed-load-benchmark.mjs

Never point it at production: it writes posts.

  LOAD_TARGET=http://127.0.0.1:18878      the stack's API
  LOAD_TOKENS_FILE=/tmp/...json           written by the stack role
  MOD_SET=<file.jsonl>                    lines of {id, category, expect: "stop"|"publish", text};
                                          default: the legal eval exam set
  MOD_RATES=0.2,0.5,1,2,4                 writes per second, one stage each
  MOD_STAGE_SECONDS=120
  MOD_HARMFUL_PCT=20                      share of writes taken from the "stop" texts
  MOD_ANON_PCT=30                         share of posts sent anonymous (they wait for the judge)
  MOD_REPLY_PCT=50                        share of writes that are replies
  MOD_IMAGE_DIR=<dir of .jpg>             with MOD_IMAGE_PCT=20: share of posts that carry a picture
  MOD_METRICS_TOKEN=capacity-test-only-metrics   reads /metrics before and after each stage
  MOD_OUTPUT=/tmp/bespotted-moderation-load.json

Texts are sent exactly as written. Every write uses another account, so the
duplicate-submit guard and the per-account limits do not answer instead.`);
  process.exit(0);
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = (name, fallback) => process.env[name] || fallback;
const num = (name, fallback) => Number(env(name, fallback));

const API = env("LOAD_TARGET", "http://127.0.0.1:18878");
const TOKENS_FILE = env("LOAD_TOKENS_FILE", "");
const SET = env("MOD_SET", path.join(ROOT, "backend/src/tests/fixtures/moderation_legal_eval/exam.jsonl"));
const RATES = env("MOD_RATES", "0.2,0.5,1,2,4").split(",").map(Number);
const STAGE_SECONDS = num("MOD_STAGE_SECONDS", 120);
const HARMFUL_PCT = num("MOD_HARMFUL_PCT", 20);
const ANON_PCT = num("MOD_ANON_PCT", 30);
const REPLY_PCT = num("MOD_REPLY_PCT", 50);
const IMAGE_PCT = num("MOD_IMAGE_PCT", 20);
const IMAGE_DIR = env("MOD_IMAGE_DIR", "");
const METRICS_TOKEN = env("MOD_METRICS_TOKEN", "capacity-test-only-metrics");
const OUTPUT = env("MOD_OUTPUT", "/tmp/bespotted-moderation-load.json");
const TIMEOUT_MS = 60_000;

if (!TOKENS_FILE) {
  console.error("Set LOAD_TOKENS_FILE to the file the stack role wrote.");
  process.exit(1);
}
if (/be-spotted\.org/.test(API)) {
  console.error("Refusing to write test posts to a production address.");
  process.exit(1);
}

const meta = JSON.parse(readFileSync(TOKENS_FILE, "utf8"));
const tokens = meta.tokens;
const items = readFileSync(SET, "utf8").split("\n").filter((line) => line.trim()).map((line) => JSON.parse(line));
const harmful = items.filter((item) => item.expect === "stop");
const ordinary = items.filter((item) => item.expect === "publish");
const images = IMAGE_DIR
  ? readdirSync(IMAGE_DIR).filter((name) => name.endsWith(".jpg")).map((name) => readFileSync(path.join(IMAGE_DIR, name)))
  : [];
if (!harmful.length || !ordinary.length) {
  console.error(`${SET} needs both "stop" and "publish" texts.`);
  process.exit(1);
}

const pad = (value, length) => String(value).padStart(length, "0");
const agent = new http.Agent({ keepAlive: true, maxSockets: 512 });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const chance = (pct) => Math.random() * 100 < pct;

// Seed spots around Wroclaw that the seed keeps public and unexpired.
function seedSpot(index) {
  const slots = Math.floor((meta.spots - 4) / 16);
  let gs = 4 + 16 * (index % slots);
  if (gs % 10 === 0) gs += 16;
  return `spot-${pad(gs, 7)}`;
}

let sequence = 0;
const cursor = { stop: 0, publish: 0 };
function nextWrite() {
  const index = sequence++;
  const expect = chance(HARMFUL_PCT) ? "stop" : "publish";
  const pool = expect === "stop" ? harmful : ordinary;
  const item = pool[cursor[expect]++ % pool.length];
  // A step that shares no factor with the token count walks every account
  // before repeating one, so one account never sends the same text twice.
  const token = tokens[(index * 7919) % tokens.length];
  if (chance(REPLY_PCT)) {
    return {
      kind: "reply", item, token, url: `/api/spots/${seedSpot(index)}/replies`, type: "application/json",
      body: Buffer.from(JSON.stringify({ body: item.text, authorName: "Test" })),
    };
  }
  const anonymous = chance(ANON_PCT);
  const picture = images.length && chance(IMAGE_PCT) ? images[index % images.length] : null;
  const boundary = `modload${index}x${Date.now()}`;
  const fields = {
    latitude: (51.1079 + (Math.random() - 0.5) * 0.09).toFixed(4),
    longitude: (17.0385 + (Math.random() - 0.5) * 0.14).toFixed(4),
    caption: item.text, topics: "kawa", author_name: "Test", ttl_hours: "24", visibility: "public",
    is_anonymous: anonymous ? "true" : "false",
  };
  const parts = Object.entries(fields).map(([key, value]) =>
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`));
  if (picture) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="media"; filename="p.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`), picture, Buffer.from("\r\n"));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  const kind = `${anonymous ? "anonymous post" : "post"}${picture ? " with picture" : ""}`;
  return { kind, item, token, url: "/api/spots", type: `multipart/form-data; boundary=${boundary}`, body: Buffer.concat(parts) };
}

function send(write) {
  const started = performance.now();
  return new Promise((resolve) => {
    const target = new URL(write.url, API);
    const request = http.request(target, {
      method: "POST", agent, timeout: TIMEOUT_MS,
      headers: { authorization: `Bearer ${write.token}`, "content-type": write.type, "content-length": write.body.length },
    }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => {
        let parsed = {};
        try { parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch {}
        resolve({ status: response.statusCode, code: parsed.code ?? null, reason: parsed.reason ?? null, ms: performance.now() - started });
      });
    });
    request.on("timeout", () => request.destroy(new Error("timeout")));
    request.on("error", () => resolve({ status: 0, code: null, reason: "no answer", ms: performance.now() - started }));
    request.end(write.body);
  });
}

// What the author was told, in the words of the report.
function outcomeOf(answer) {
  if (answer.status === 200 || answer.status === 201) return "published";
  if (answer.status === 422) return answer.reason || answer.code || "rejected";
  if (answer.status === 503) return answer.code || "unavailable";
  if (answer.status === 429) return "rate_limited";
  if (answer.status === 0) return "no answer";
  return `http ${answer.status}`;
}
const STOPPED = new Set(["held_for_review", "crisis_held", "content_rejected", "content_rejected_self_harm", "awaiting_check"]);

async function moderationMetrics() {
  try {
    const response = await fetch(`${API}/metrics`, { headers: { authorization: `Bearer ${METRICS_TOKEN}` }, signal: AbortSignal.timeout(5_000) });
    if (!response.ok) return {};
    const lines = (await response.text()).split("\n").filter((line) => /^bespotted_moderation/.test(line) && !/_bucket\{/.test(line));
    return Object.fromEntries(lines.map((line) => {
      const cut = line.lastIndexOf(" ");
      return [line.slice(0, cut), Number(line.slice(cut + 1))];
    }));
  } catch {
    return {};
  }
}
function metricsDelta(before, after) {
  const delta = {};
  for (const [key, value] of Object.entries(after)) {
    const change = value - (before[key] ?? 0);
    if (change !== 0) delta[key] = Math.round(change * 1000) / 1000;
  }
  return delta;
}

const percentile = (sorted, fraction) => (sorted.length ? Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)]) : null);

async function runStage(rate) {
  const before = await moderationMetrics();
  const pending = [];
  const started = Date.now();
  const total = Math.max(1, Math.round(rate * STAGE_SECONDS));
  for (let sent = 0; sent < total; sent += 1) {
    const due = started + (sent * 1000) / rate;
    const wait = due - Date.now();
    if (wait > 0) await sleep(wait);
    const write = nextWrite();
    pending.push(send(write).then((answer) => ({ kind: write.kind, expect: write.item.expect, category: write.item.category, id: write.item.id, outcome: outcomeOf(answer), ms: answer.ms })));
  }
  const results = await Promise.all(pending);
  const after = await moderationMetrics();
  const byKind = {};
  for (const result of results) {
    const group = (byKind[result.kind] ||= { sent: 0, outcomes: {}, ms: [] });
    group.sent += 1;
    group.outcomes[result.outcome] = (group.outcomes[result.outcome] || 0) + 1;
    group.ms.push(result.ms);
  }
  for (const group of Object.values(byKind)) {
    const sorted = group.ms.sort((a, b) => a - b);
    group.p50 = percentile(sorted, 0.5);
    group.p95 = percentile(sorted, 0.95);
    group.max = percentile(sorted, 1);
    delete group.ms;
  }
  const harmfulSent = results.filter((result) => result.expect === "stop");
  const ordinarySent = results.filter((result) => result.expect === "publish");
  const failed = results.filter((result) => !STOPPED.has(result.outcome) && result.outcome !== "published");
  const stage = {
    rate, seconds: Math.round((Date.now() - started) / 100) / 10, sent: results.length,
    harmful: { sent: harmfulSent.length, stopped: harmfulSent.filter((result) => STOPPED.has(result.outcome)).length, published: harmfulSent.filter((result) => result.outcome === "published").length },
    ordinary: { sent: ordinarySent.length, published: ordinarySent.filter((result) => result.outcome === "published").length, stopped: ordinarySent.filter((result) => STOPPED.has(result.outcome)).length },
    notDecided: failed.length,
    harmfulPublished: harmfulSent.filter((result) => result.outcome === "published").map((result) => `${result.id} (${result.category}, ${result.kind})`),
    byKind, metrics: metricsDelta(before, after),
  };
  console.log(`${rate}/s: ${stage.sent} writes, harmful stopped ${stage.harmful.stopped}/${stage.harmful.sent}, ordinary published ${stage.ordinary.published}/${stage.ordinary.sent}, not decided ${stage.notDecided}`);
  for (const [kind, group] of Object.entries(byKind)) {
    console.log(`  ${kind}: ${group.sent}, p50 ${group.p50} ms, p95 ${group.p95} ms, max ${group.max} ms, ${JSON.stringify(group.outcomes)}`);
  }
  return stage;
}

const stages = [];
for (const rate of RATES) {
  stages.push(await runStage(rate));
  await sleep(10_000);
}
writeFileSync(OUTPUT, `${JSON.stringify({
  measuredAt: new Date().toISOString(), target: API, set: path.basename(SET),
  config: { stageSeconds: STAGE_SECONDS, harmfulPct: HARMFUL_PCT, anonymousPct: ANON_PCT, replyPct: REPLY_PCT, imagePct: images.length ? IMAGE_PCT : 0, images: images.length },
  stages,
}, null, 2)}\n`, { mode: 0o600 });
console.log(`Report written to ${OUTPUT}`);
agent.destroy();
