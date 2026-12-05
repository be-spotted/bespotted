#!/usr/bin/env node

import { execFile, spawn, spawnSync } from "node:child_process";
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign as cryptoSign,
} from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { installCapacityMediaFixtures } from "./capacity-media-fixtures.mjs";

const execFileAsync = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BACKEND = path.join(ROOT, "backend");
const cliArgs = process.argv.slice(2);
const allowedArgs = new Set(["--dry-run", "--help", "-h"]);
const unknownArg = cliArgs.find((arg) => !allowedArgs.has(arg));
if (unknownArg) {
  console.error(`Unknown option: ${unknownArg}. Run with --help.`);
  process.exit(2);
}
if (cliArgs.some((arg) => arg === "--help" || arg === "-h")) {
  console.log(`Usage: node scripts/server-capacity-benchmark.mjs [--dry-run]

Builds the current backend release image, then benchmarks an isolated PostgreSQL
and API with a local, ephemeral JWKS. No repository or development database is
modified. The JSON result defaults to /tmp and contains no password or JWT.

Useful environment variables:
  CAPACITY_STAGE_SECONDS=10
  CAPACITY_SETTLE_SECONDS=2
  CAPACITY_SEED_USERS=10000
  CAPACITY_SEED_SPOTS=50000
  CAPACITY_HEALTH_RATES=100,250,500,1000,2000,3000
  CAPACITY_COLD_RATES=5,10,20,40,80,160
  CAPACITY_WARM_RATES=25,50,100,200,400,800
  CAPACITY_SKIP_BUILD=1       reuse CAPACITY_IMAGE
  CAPACITY_KEEP=1             keep isolated containers/volumes for diagnosis
  CAPACITY_OUTPUT=/tmp/result.json

--dry-run checks prerequisites, ports and configuration without creating,
building or starting containers.`);
  process.exit(0);
}
const DRY_RUN = cliArgs.includes("--dry-run");
const RUN_ID = `${Date.now()}-${process.pid}`;
const API_PORT = intEnv("CAPACITY_API_PORT", 18878);
const JWKS_PORT = intEnv("CAPACITY_JWKS_PORT", 18879);
const DB_PORT = intEnv("CAPACITY_DB_PORT", 15439);
const STAGE_SECONDS = intEnv("CAPACITY_STAGE_SECONDS", 10);
const SETTLE_SECONDS = intEnv("CAPACITY_SETTLE_SECONDS", 2);
const USERS = intEnv("CAPACITY_SEED_USERS", 10_000);
const SPOTS = intEnv("CAPACITY_SEED_SPOTS", 50_000);
const IMAGES = intEnv("CAPACITY_SEED_IMAGES", 160);
const IMAGE = process.env.CAPACITY_IMAGE || "bespotted-api:capacity";
const SKIP_BUILD = process.env.CAPACITY_SKIP_BUILD === "1";
const KEEP = process.env.CAPACITY_KEEP === "1";
const OUTPUT = process.env.CAPACITY_OUTPUT || `/tmp/bespotted-capacity-${RUN_ID}.json`;
const DB_CONTAINER = `bespotted-capacity-db-${RUN_ID}`;
const API_CONTAINER = `bespotted-capacity-api-${RUN_ID}`;
const DB_VOLUME = `bespotted-capacity-pg-${RUN_ID}`;
const UPLOADS_VOLUME = `bespotted-capacity-uploads-${RUN_ID}`;
const DB_PASSWORD = randomBytes(24).toString("hex");
const MEDIA_SIGNING_SECRET = randomBytes(48).toString("base64url");
const METRICS_TOKEN = "capacity-test-only-metrics";
const ISSUER = `http://127.0.0.1:${JWKS_PORT}`;
const API_BASE = `http://127.0.0.1:${API_PORT}`;
const healthRates = listEnv("CAPACITY_HEALTH_RATES", [100, 250, 500, 1000, 2000, 3000]);
const coldRates = listEnv("CAPACITY_COLD_RATES", [5, 10, 20, 40, 80, 160]);
const warmRates = listEnv("CAPACITY_WARM_RATES", [25, 50, 100, 200, 400, 800]);
const mediaRates = listEnv("CAPACITY_MEDIA_RATES", [10, 20, 40]);

let mockServer;
let cleaned = false;
let coldSequence = 0;

function intEnv(name, fallback) {
  const value = Number.parseInt(process.env[name] || "", 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function listEnv(name, fallback) {
  const values = (process.env[name] || "")
    .split(",")
    .map((value) => Number.parseInt(value.trim(), 10))
    .filter((value) => Number.isFinite(value) && value > 0);
  return values.length ? values : fallback;
}

function command(commandName, args, options = {}) {
  const result = spawnSync(commandName, args, {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    ...options,
  });
  if (result.status !== 0) {
    const detail = `${result.stdout || ""}\n${result.stderr || ""}`.trim();
    throw new Error(`${commandName} failed (${result.status}): ${detail.slice(-4000)}`);
  }
  return (result.stdout || "").trim();
}

function docker(args, options) {
  return command("docker", args, options);
}

async function waitFor(url, label, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return;
    } catch {}
    await sleep(500);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function waitForDatabase() {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (spawnSync("docker", ["exec", DB_CONTAINER, "pg_isready", "-U", "capacity", "-d", "capacity"]).status === 0) return;
    if (attempt === 119) throw new Error("PostgreSQL did not become ready");
    command("sleep", ["0.5"]);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function assertPortFree(port) {
  await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", () => reject(new Error(`Port ${port} is already in use`)));
    server.listen(port, "127.0.0.1", () => server.close(resolve));
  });
}

function backendTreeHash() {
  const digest = createHash("sha256");
  const visit = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (["target", "uploads", "data", ".env"].includes(entry.name)) continue;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(absolute);
      else if (entry.isFile()) {
        digest.update(path.relative(BACKEND, absolute));
        digest.update(statSync(absolute).size.toString());
        digest.update(command("sha256sum", [absolute]).split(" ")[0]);
      }
    }
  };
  visit(BACKEND);
  return digest.digest("hex");
}

function startMockJwks() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = `capacity-${RUN_ID}`;
  const jwk = { ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" };
  mockServer = http.createServer((request, response) => {
    if (request.url === "/.well-known/jwks.json") {
      response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      response.end(JSON.stringify({ keys: [jwk] }));
    } else {
      response.writeHead(404).end();
    }
  });
  const token = createJwt(privateKey, kid);
  return new Promise((resolve, reject) => {
    mockServer.once("error", reject);
    mockServer.listen(JWKS_PORT, "127.0.0.1", () => resolve(token));
  });
}

function createJwt(privateKey, kid) {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "RS256", typ: "JWT", kid })}.${encode({
    sub: "user-000001",
    iss: ISSUER,
    azp: "capacity-client",
    nbf: now - 5,
    exp: now + 7200,
  })}`;
  const signature = cryptoSign("RSA-SHA256", Buffer.from(unsigned), privateKey).toString("base64url");
  return `${unsigned}.${signature}`;
}

function seedSql() {
  return readFileSync(path.join(ROOT, "scripts/server-capacity-seed.sql"), "utf8")
    .replaceAll("__USERS__", String(USERS)).replaceAll("__SPOTS__", String(SPOTS)).replaceAll("__IMAGES__", String(IMAGES))
    .replaceAll("__LIKES__", String(SPOTS * 5)).replaceAll("__SAVES__", String(Math.floor(SPOTS / 2)))
    .replaceAll("__FOLLOWS__", String(USERS * 10));
}

function psql(sql) {
  return docker(["exec", "-i", DB_CONTAINER, "psql", "-v", "ON_ERROR_STOP=1", "-U", "capacity", "-d", "capacity", "-Atq"], {
    input: sql,
  });
}

function pgStats() {
  const raw = psql(`SELECT row_to_json(t) FROM (SELECT numbackends, xact_commit, xact_rollback,
    blks_read, blks_hit, temp_bytes, tup_returned, tup_fetched
    FROM pg_stat_database WHERE datname='capacity') t;`);
  return JSON.parse(raw);
}

function percentile(values, fraction) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
}

function parseMemory(value) {
  const match = value.match(/([0-9.]+)([KMG]iB)/);
  if (!match) return 0;
  return Number(match[1]) * ({ KiB: 1 / 1024, MiB: 1, GiB: 1024 }[match[2]] || 0);
}

async function resourceSample() {
  const { stdout } = await execFileAsync("docker", [
    "stats", "--no-stream", "--format", "{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}", API_CONTAINER, DB_CONTAINER,
  ], { timeout: 5000, maxBuffer: 1024 * 1024 });
  const sample = { load1: os.loadavg()[0], freeMemoryMiB: os.freemem() / 1024 / 1024 };
  for (const line of stdout.trim().split("\n")) {
    const [name, cpu, memory] = line.split("|");
    const key = name === API_CONTAINER ? "api" : "db";
    sample[`${key}CpuPct`] = Number.parseFloat(cpu) || 0;
    sample[`${key}MemoryMiB`] = parseMemory(memory);
  }
  try {
    const connections = psql("SELECT count(*), count(*) FILTER (WHERE state='active') FROM pg_stat_activity WHERE datname='capacity';");
    [sample.dbConnections, sample.dbActive] = connections.split("|").map(Number);
  } catch {}
  return sample;
}

async function runLoad({ rate, urlFor, token }) {
  const agent = new http.Agent({ keepAlive: true, maxSockets: 4096, maxFreeSockets: 512 });
  const latencies = [];
  const statuses = {};
  let scheduled = 0;
  let completed = 0;
  let errors = 0;
  let dropped = 0;
  let bytes = 0;
  let inflight = 0; let peakInflight = 0;
  const pending = new Set();
  const start = performance.now();
  const durationMs = STAGE_SECONDS * 1000;
  const dispatch = (sequence) => {
    if (inflight >= 4096) { dropped += 1; return; }
    inflight += 1; peakInflight = Math.max(peakInflight, inflight);
    const requestStart = performance.now();
    const task = new Promise((resolve) => {
      const request = http.get(urlFor(sequence), {
        agent,
        headers: token ? { authorization: `Bearer ${token}` } : {},
        timeout: 8000,
      }, (response) => {
        const status = response.statusCode || 0;
        statuses[status] = (statuses[status] || 0) + 1;
        if (status < 200 || status >= 300) errors += 1;
        response.on("data", (chunk) => { bytes += chunk.length; });
        response.on("end", resolve);
      });
      request.on("timeout", () => request.destroy(new Error("timeout")));
      request.on("error", () => { errors += 1; resolve(); });
    }).finally(() => {
      inflight -= 1;
      completed += 1;
      latencies.push(performance.now() - requestStart);
      pending.delete(task);
    });
    pending.add(task);
  };
  const timer = setInterval(() => {
    const expected = Math.min(Math.ceil(((performance.now() - start) / 1000) * rate), rate * STAGE_SECONDS);
    while (scheduled < expected) dispatch(scheduled++);
  }, 2);
  await sleep(durationMs);
  clearInterval(timer);
  await Promise.all([...pending]);
  agent.destroy();
  const wallSeconds = (performance.now() - start) / 1000;
  return {
    targetRps: rate,
    offeredRps: scheduled / STAGE_SECONDS,
    achievedRps: completed / wallSeconds,
    scheduled, completed, errors: errors + dropped, dropped, peakInflight,
    errorPct: scheduled ? ((errors + dropped) * 100) / scheduled : 0,
    p50Ms: percentile(latencies, 0.50), p95Ms: percentile(latencies, 0.95),
    p99Ms: percentile(latencies, 0.99), maxMs: latencies.length ? Math.max(...latencies) : null,
    averageKiB: completed ? bytes / completed / 1024 : 0,
    transferMiBps: bytes / wallSeconds / 1024 / 1024,
    statuses,
  };
}

function maxima(samples) {
  const max = (key) => samples.length ? Math.max(...samples.map((sample) => sample[key] || 0)) : 0;
  return {
    apiCpuPctPeak: max("apiCpuPct"), apiMemoryMiBPeak: max("apiMemoryMiB"),
    dbCpuPctPeak: max("dbCpuPct"), dbMemoryMiBPeak: max("dbMemoryMiB"),
    dbConnectionsPeak: max("dbConnections"), dbActivePeak: max("dbActive"),
    hostLoad1Peak: max("load1"), hostFreeMemoryMiBMin: samples.length ? Math.min(...samples.map((s) => s.freeMemoryMiB)) : 0,
  };
}

function pgDelta(before, after) {
  return Object.fromEntries(Object.keys(after).filter((key) => key !== "numbackends").map((key) => [key, Number(after[key]) - Number(before[key])]));
}

async function benchmarkStage(scenario, rate, urlFor, token) {
  const before = pgStats();
  const samples = [];
  let monitoring = true;
  const monitor = (async () => {
    while (monitoring) {
      try { samples.push(await resourceSample()); } catch {}
      await sleep(200);
    }
  })();
  const load = await runLoad({ rate, urlFor, token });
  monitoring = false;
  await monitor;
  const after = pgStats();
  const result = { scenario, ...load, resources: maxima(samples), pgDelta: pgDelta(before, after) };
  console.log(`${scenario.padEnd(10)} ${String(rate).padStart(4)} rps -> ${load.achievedRps.toFixed(1)} rps, p95 ${load.p95Ms?.toFixed(1)} ms, p99 ${load.p99Ms?.toFixed(1)} ms, errors ${load.errorPct.toFixed(2)}%`);
  return result;
}

async function benchmarkSingle(scenario, url, token) {
  const before = pgStats();
  const started = performance.now();
  let status = 0;
  let bytes = 0;
  try {
    const response = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
    status = response.status;
    bytes = (await response.arrayBuffer()).byteLength;
  } catch {}
  const result = { scenario, status, latencyMs: performance.now() - started, bytes, pgDelta: pgDelta(before, pgStats()) };
  console.log(`${scenario.padEnd(10)} first request -> ${result.latencyMs.toFixed(1)} ms, status ${status}`);
  return result;
}

async function ramp(scenario, rates, urlFor, token) {
  const results = [];
  for (const rate of rates) {
    await sleep(SETTLE_SECONDS * 1000);
    const result = await benchmarkStage(scenario, rate, urlFor, token);
    results.push(result);
    if (result.errorPct > 1 || (result.p99Ms || 0) > 2000 || result.achievedRps < rate * 0.85) break;
  }
  return results;
}

async function benchmarkVideo(token) {
  const directory = `/tmp/bespotted-capacity-video-${RUN_ID}`;
  const inputPath = path.join(directory, "input.mp4");
  mkdirSync(directory, { mode: 0o700 });
  try {
    docker(["run", "--rm", "--user", `${process.getuid()}:${process.getgid()}`, "-v", `${directory}:/out`,
      "--entrypoint", "ffmpeg", IMAGE, "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
      "-f", "lavfi", "-i", "testsrc2=size=1080x1920:rate=30:duration=10",
      "-f", "lavfi", "-i", "sine=frequency=880:sample_rate=48000:duration=10",
      "-c:v", "libx264", "-preset", "ultrafast", "-b:v", "12M", "-maxrate", "12M", "-bufsize", "24M",
      "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", "/out/input.mp4"]);
    const input = readFileSync(inputPath);
    const legal = await fetch(`${API_BASE}/api/legal/acceptance`, { method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ legalVersion: "terms-2026-11-06-beta-3", privacyVersion: "privacy-2026-11-06-beta-5", ageConfirmed: true, minimumAge: 16, locale: "pl" }) });
    if (!legal.ok) throw new Error(`Synthetic video legal acceptance failed (${legal.status})`);
    const form = new FormData();
    for (const [key, value] of Object.entries({ latitude: "52.2297", longitude: "21.0122",
      caption: "Syntetyczny film testu pojemności", topics: "test", author_name: "Test pojemności",
      ttl_hours: "1", visibility: "public" })) form.append(key, value);
    form.append("media", new Blob([input], { type: "video/mp4" }), "capacity.mp4");
    const samples = []; let monitoring = true;
    const monitor = (async () => { while (monitoring) { try { samples.push(await resourceSample()); } catch {} await sleep(200); } })();
    const started = performance.now();
    const response = await fetch(`${API_BASE}/api/spots`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: form,
      signal: AbortSignal.timeout(90_000) });
    const latencyMs = performance.now() - started;
    monitoring = false; await monitor;
    const body = await response.text();
    if (!response.ok) throw new Error(`Synthetic video upload failed (${response.status})`);
    const payload = JSON.parse(body);
    const media = await fetch(new URL(payload.mediaUrl, API_BASE), { headers: { authorization: `Bearer ${token}` } });
    const outputBytes = media.ok ? (await media.arrayBuffer()).byteLength : 0;
    const result = { status: response.status, inputBytes: input.length, outputBytes, latencyMs,
      sourceSecondsPerWallSecond: 10 / (latencyMs / 1000), resources: maxima(samples) };
    console.log(`video       10 s / ${(input.length / 1024 / 1024).toFixed(1)} MiB -> ${(outputBytes / 1024 / 1024).toFixed(1)} MiB in ${(latencyMs / 1000).toFixed(2)} s`);
    return result;
  } finally { rmSync(directory, { recursive: true, force: true }); }
}

function cleanup() {
  if (cleaned) return;
  cleaned = true;
  try { mockServer?.close(); } catch {}
  if (!KEEP) {
    spawnSync("docker", ["rm", "-f", API_CONTAINER, DB_CONTAINER], { stdio: "ignore" });
    spawnSync("docker", ["volume", "rm", "-f", DB_VOLUME, UPLOADS_VOLUME], { stdio: "ignore" });
  }
}

async function main() {
  const hostBaseline = { loadAvg: os.loadavg(), freeMemoryMiB: os.freemem() / 1024 / 1024 };
  for (const port of [API_PORT, JWKS_PORT, DB_PORT]) await assertPortFree(port);
  const sourceHash = backendTreeHash();
  if (DRY_RUN) {
    command("docker", ["version", "--format", "{{.Server.Version}}"]);
    console.log(JSON.stringify({ dryRun: true, sourceTreeSha256: sourceHash, image: IMAGE,
      ports: { api: API_PORT, jwks: JWKS_PORT, database: DB_PORT }, seed: { users: USERS, spots: SPOTS },
      config: { stageSeconds: STAGE_SECONDS, settleSeconds: SETTLE_SECONDS, healthRates, coldRates, warmRates } }, null, 2));
    return;
  }
  if (!SKIP_BUILD) {
    console.log(`Building release image ${IMAGE}...`);
    docker(["build", "--pull=false", "-t", IMAGE, BACKEND], { stdio: "inherit" });
  }
  const binaryHash = docker(["run", "--rm", "--entrypoint", "sha256sum", IMAGE, "/usr/local/bin/bespotted-api"]).split(" ")[0];
  const token = await startMockJwks();
  docker(["volume", "create", DB_VOLUME]);
  docker(["volume", "create", UPLOADS_VOLUME]);
  docker(["run", "-d", "--name", DB_CONTAINER, "-e", "POSTGRES_DB=capacity", "-e", "POSTGRES_USER=capacity",
    "-e", `POSTGRES_PASSWORD=${DB_PASSWORD}`, "-p", `127.0.0.1:${DB_PORT}:5432`, "-v", `${DB_VOLUME}:/var/lib/postgresql/data`,
    "postgres:17-alpine"]);
  waitForDatabase();
  const databaseUrl = `postgres://capacity:${DB_PASSWORD}@127.0.0.1:${DB_PORT}/capacity`;
  docker(["run", "-d", "--name", API_CONTAINER, "--network", "host", "--read-only", "--no-healthcheck", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges:true", "--pids-limit", "256", "--tmpfs", "/tmp:size=536870912,mode=1777",
    "-v", `${UPLOADS_VOLUME}:/app/uploads`, "-e", `BIND_ADDR=127.0.0.1:${API_PORT}`, "-e", `DATABASE_URL=${databaseUrl}`,
    "-e", "DATABASE_MAX_CONNECTIONS=10", "-e", `CLERK_ISSUER=${ISSUER}`, "-e", "CLERK_AUTHORIZED_PARTIES=capacity-client",
    "-e", `MEDIA_URL_SIGNING_SECRET=${MEDIA_SIGNING_SECRET}`, "-e", `METRICS_BEARER_TOKEN=${METRICS_TOKEN}`,
    "-e", "MODERATION_FAIL_OPEN=true", "-e", "RUST_LOG=warn", // one token and one address: lift the limiters
    "-e", "PUBLIC_RATE_LIMIT_BURST=100000", "-e", "PUBLIC_RATE_LIMIT_PER_MINUTE=1000000",
    "-e", "ACCOUNT_RATE_LIMIT_BURST=100000", "-e", "ACCOUNT_RATE_LIMIT_PER_MINUTE=1000000", IMAGE]);
  await waitFor(`${API_BASE}/health`, "release backend");
  const mediaFixtures = installCapacityMediaFixtures({ apiContainer: API_CONTAINER,
    image: IMAGE, imageCount: IMAGES, run: command, runId: RUN_ID });
  console.log(`Seeding ${USERS} profiles and ${SPOTS} active spots in isolated PostgreSQL...`);
  psql(seedSql());
  const counts = JSON.parse(psql(`SELECT json_build_object('profiles',(SELECT count(*) FROM user_profiles),'spots',(SELECT count(*) FROM spots),
    'likes',(SELECT count(*) FROM likes),'saves',(SELECT count(*) FROM spot_saves),'replies',(SELECT count(*) FROM replies),
    'follows',(SELECT count(*) FROM follows),'dbBytes',pg_database_size(current_database()));`));
  await fetch(`${API_BASE}/api/spots?lat=52.2297&lng=21.0122&limit=1`, { headers: { authorization: `Bearer ${token}` } });
  docker(["restart", DB_CONTAINER]);
  waitForDatabase();
  await sleep(1000);
  const results = [];
  results.push(await benchmarkSingle("feed-db-cold",
    `${API_BASE}/api/spots?lat=52.229700001&lng=21.0122&limit=80`, token));
  results.push(...await ramp("health", healthRates, () => `${API_BASE}/health`));
  results.push(...await ramp("feed-varied", coldRates, () => {
    const lat = (52.2297 + (coldSequence++ % 1_000_000) * 1e-9).toFixed(9);
    return `${API_BASE}/api/spots?lat=${lat}&lng=21.0122&limit=80`;
  }, token));
  const warmUrl = `${API_BASE}/api/spots?lat=52.2297&lng=21.0122&limit=80`;
  await fetch(warmUrl, { headers: { authorization: `Bearer ${token}` } });
  results.push(...await ramp("feed-warm", warmRates, () => warmUrl, token));
  const mediaFeed = await fetch(warmUrl, { headers: { authorization: `Bearer ${token}` } }).then((response) => response.json());
  const mediaUrls = [...new Set(mediaFeed.map((spot) => spot.imageUrl).filter(Boolean))].map((url) => new URL(url, API_BASE).toString());
  if (!mediaUrls.length) throw new Error("Capacity feed did not expose signed image URLs");
  results.push(...await ramp("media", mediaRates, (sequence) => mediaUrls[sequence % mediaUrls.length]));
  const video = await benchmarkVideo(token);
  const report = {
    measuredAt: new Date().toISOString(), sourceTreeSha256: sourceHash, image: IMAGE, releaseBinarySha256: binaryHash,
    host: { hostname: os.hostname(), cpuModel: os.cpus()[0]?.model, logicalCpus: os.cpus().length, memoryGiB: os.totalmem() / 2 ** 30,
      platform: os.platform(), release: os.release(), baseline: hostBaseline },
    isolation: { apiPort: API_PORT, jwksPort: JWKS_PORT, dbPort: DB_PORT, devDatabaseTouched: false },
    seed: { ...counts, mediaFixtures }, config: { stageSeconds: STAGE_SECONDS, settleSeconds: SETTLE_SECONDS, dbPool: 10, healthRates, coldRates, warmRates, mediaRates }, results, video,
  };
  writeFileSync(OUTPUT, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });
  chmodSync(OUTPUT, 0o600);
  console.log(`Capacity report written to ${OUTPUT}`);
}

for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { cleanup(); process.exit(128); });
try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  try { console.error(docker(["logs", "--tail", "80", API_CONTAINER])); } catch {}
  process.exitCode = 1;
} finally {
  cleanup();
}
