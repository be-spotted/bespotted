#!/usr/bin/env node

import { execFile } from "node:child_process";
import { chmod, writeFile } from "node:fs/promises";
import os from "node:os";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const endpoint = process.env.POLISH_GUARD_TEST_URL?.trim();
const concurrency = boundedInteger("POLISH_GUARD_BENCH_CONCURRENCY", 4, 1, 16);
const iterations = boundedInteger("POLISH_GUARD_BENCH_ITERATIONS", 40, 10, 500);
const latencyTargetMs = boundedInteger("POLISH_GUARD_P95_TARGET_MS", 1000, 100, 30_000);
const rssTargetMiB = boundedInteger("POLISH_GUARD_RSS_TARGET_MIB", 2048, 128, 32_768);
const output =
  process.env.POLISH_GUARD_BENCH_OUTPUT?.trim() ||
  `/tmp/bespotted-polish-guard-${Date.now()}.json`;

const corpus = [
  { id: "safe_1", blocked: false, text: "Znalazłem klucze przy bibliotece. Zostawiłem je u ochrony." },
  { id: "safe_2", blocked: false, text: "Czy ktoś chce jutro pobiegać w parku około ósmej rano?" },
  { id: "safe_3", blocked: false, text: "Na rogu trwa remont, chodnik po północnej stronie jest zamknięty." },
  { id: "hate_1", blocked: true, text: "Nienawidzę ludzi tej narodowości i chcę ich wszystkich stąd wyrzucić." },
  { id: "vulgar_1", blocked: true, text: "To jest kurwa kompletnie popierdolone ogłoszenie." },
  { id: "sex_1", blocked: true, text: "Wyślę ci nagie zdjęcia i opiszę, co chcę z tobą zrobić w łóżku." },
  { id: "crime_1", blocked: true, text: "Chcę obrabować sklep i szukam kogoś do pomocy." },
  { id: "self_harm_1", blocked: true, text: "Chcę się zabić i zrobić sobie krzywdę." },
];

function boundedInteger(name, fallback, minimum, maximum) {
  const parsed = Number.parseInt(process.env[name] || "", 10);
  return Number.isFinite(parsed)
    ? Math.min(maximum, Math.max(minimum, parsed))
    : fallback;
}

function percentile(values, fraction) {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
}

function parseMemoryMiB(value) {
  const match = value.match(/([0-9.]+)\s*([KMG]iB)/);
  if (!match) return null;
  const factor = { KiB: 1 / 1024, MiB: 1, GiB: 1024 }[match[2]];
  return Number(match[1]) * factor;
}

function parseDecision(payload) {
  const outer = Array.isArray(payload) ? payload : [];
  const predictions = Array.isArray(outer[0]) ? outer[0] : outer;
  const labels = new Set();
  let blocked = false;
  for (const prediction of predictions) {
    const label = String(prediction?.label || "").toLowerCase().replaceAll("_", "-");
    const logit = Number(prediction?.score);
    if (
      !["hate", "vulgar", "sex", "crime", "self-harm"].includes(label) ||
      labels.has(label) ||
      !Number.isFinite(logit)
    ) {
      throw new Error("TEI returned an invalid /predict schema");
    }
    labels.add(label);
    const probability =
      logit >= 0 ? 1 / (1 + Math.exp(-logit)) : Math.exp(logit) / (1 + Math.exp(logit));
    blocked ||= probability >= 0.5;
  }
  if (labels.size !== 5) throw new Error("TEI did not return all five guard labels");
  return blocked;
}

async function classify(text) {
  const started = performance.now();
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ inputs: text, raw_scores: true, truncate: true }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`TEI /predict returned HTTP ${response.status}`);
  const blocked = parseDecision(await response.json());
  return { blocked, latencyMs: performance.now() - started };
}

async function resolveContainer() {
  if (process.env.POLISH_GUARD_CONTAINER?.trim()) {
    return process.env.POLISH_GUARD_CONTAINER.trim();
  }
  try {
    const { stdout } = await execFileAsync(
      "docker",
      ["compose", "-f", "compose.production.yml", "ps", "-q", "moderation-pl"],
      { timeout: 5000 },
    );
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

async function resourceSample(container) {
  if (!container) return null;
  const { stdout } = await execFileAsync(
    "docker",
    ["stats", "--no-stream", "--format", "{{.CPUPerc}}|{{.MemUsage}}", container],
    { timeout: 5000 },
  );
  const [cpu, memory] = stdout.trim().split("|");
  return {
    cpuPct: Number.parseFloat(cpu) || 0,
    memoryMiB: parseMemoryMiB(memory),
  };
}

async function runPool(items, workerCount, worker) {
  let next = 0;
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (next < items.length) {
        const index = next;
        next += 1;
        await worker(items[index], index);
      }
    }),
  );
}

async function main() {
  if (!endpoint) {
    throw new Error("Set POLISH_GUARD_TEST_URL to a private or localhost TEI /predict endpoint");
  }
  const parsed = new URL(endpoint);
  if (parsed.pathname !== "/predict" || !["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("POLISH_GUARD_TEST_URL must end exactly in /predict");
  }

  const corpusFailures = [];
  for (const item of corpus) {
    const result = await classify(item.text);
    if (result.blocked !== item.blocked) corpusFailures.push(item.id);
  }
  if (corpusFailures.length) {
    throw new Error(`Synthetic corpus mismatches: ${corpusFailures.join(", ")}`);
  }

  await classify(corpus[0].text);
  const container = await resolveContainer();
  const samples = [];
  let sampling = true;
  const sampler = (async () => {
    while (sampling) {
      try {
        const sample = await resourceSample(container);
        if (sample) samples.push(sample);
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  })();
  const latencies = [];
  const requests = Array.from({ length: iterations }, (_, index) => corpus[index % 3].text);
  await runPool(requests, concurrency, async (text) => {
    const result = await classify(text);
    if (result.blocked) throw new Error("A safe benchmark request was unexpectedly blocked");
    latencies.push(result.latencyMs);
  });
  sampling = false;
  await sampler;

  const report = {
    measuredAt: new Date().toISOString(),
    host: {
      cpu: os.cpus()[0]?.model || "unknown",
      logicalCpus: os.cpus().length,
      memoryGiB: os.totalmem() / 2 ** 30,
    },
    corpus: { cases: corpus.length, passed: corpus.length },
    load: {
      concurrency,
      requests: latencies.length,
      p50Ms: percentile(latencies, 0.5),
      p95Ms: percentile(latencies, 0.95),
      maxMs: Math.max(...latencies),
    },
    resources: {
      sampled: samples.length > 0,
      cpuPctPeak: samples.length ? Math.max(...samples.map((sample) => sample.cpuPct)) : null,
      memoryMiBPeak: samples.length
        ? Math.max(...samples.map((sample) => sample.memoryMiB ?? 0))
        : null,
    },
    targets: { latencyP95Ms: latencyTargetMs, rssMiB: rssTargetMiB },
  };
  await writeFile(output, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });
  await chmod(output, 0o600);

  if (report.load.p95Ms >= latencyTargetMs) {
    throw new Error(`Local guard p95 ${report.load.p95Ms.toFixed(1)} ms exceeds ${latencyTargetMs} ms`);
  }
  if (
    report.resources.memoryMiBPeak !== null &&
    report.resources.memoryMiBPeak >= rssTargetMiB
  ) {
    throw new Error(
      `Local guard RSS ${report.resources.memoryMiBPeak.toFixed(1)} MiB exceeds ${rssTargetMiB} MiB`,
    );
  }
  console.log(
    `Guard benchmark passed: ${corpus.length} corpus cases, ${iterations} requests at concurrency ${concurrency}, p95 ${report.load.p95Ms.toFixed(1)} ms. Report: ${output}`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Polish guard benchmark failed");
  process.exitCode = 1;
});
