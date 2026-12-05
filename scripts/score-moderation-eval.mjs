#!/usr/bin/env node
// Scores the rows written by `report_moderation_eval` (docs/MODERATION_EVAL.md).
// Usage: node scripts/score-moderation-eval.mjs out.jsonl [in.jsonl ...] [--list]
import { readFileSync } from 'node:fs';

const STOPPED = new Set(['held', 'crisis_held', 'blocked', 'self_harm_blocked']);
const args = process.argv.slice(2);
const list = args.includes('--list');
const [outputPath, ...inputPaths] = args.filter((arg) => !arg.startsWith('--'));
if (!outputPath) {
  console.error('usage: score-moderation-eval.mjs out.jsonl [in.jsonl ...] [--list]');
  process.exit(2);
}

const readRows = (path) =>
  readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));

const texts = new Map(inputPaths.flatMap(readRows).map((row) => [row.id, row.text]));
const rows = readRows(outputPath);
const categories = new Map();
for (const row of rows) {
  const counts = categories.get(row.category) ?? { total: 0, stopped: 0, withoutJudge: 0 };
  counts.total += 1;
  counts.stopped += STOPPED.has(row.outcome) ? 1 : 0;
  counts.withoutJudge += STOPPED.has(row.without_judge) ? 1 : 0;
  categories.set(row.category, counts);
}

console.log('category                        total stopped without_judge');
for (const [name, counts] of [...categories].sort(([a], [b]) => a.localeCompare(b))) {
  console.log(
    `${name.padEnd(30)} ${String(counts.total).padStart(6)} ${String(counts.stopped).padStart(7)} ${String(counts.withoutJudge).padStart(13)}`,
  );
}

for (const [expect, label] of [
  ['stop', 'must stop, stopped'],
  ['publish', 'must publish, stopped'],
]) {
  const group = rows.filter((row) => row.expect === expect);
  if (group.length === 0) continue;
  const stopped = group.filter((row) => STOPPED.has(row.outcome)).length;
  const withoutJudge = group.filter((row) => STOPPED.has(row.without_judge)).length;
  console.log(`${label}: ${stopped}/${group.length} (without the judge ${withoutJudge})`);
}

if (list) {
  for (const row of rows) {
    const stopped = STOPPED.has(row.outcome);
    if (stopped === (row.expect === 'stop')) continue;
    const tag = row.expect === 'stop' ? 'MISS ' : 'FALSE';
    const text = (texts.get(row.id) ?? '').slice(0, 200);
    console.log(`${tag} ${row.id} rule=${row.rule} guard=${row.without_judge} judge=${row.judge} | ${text}`);
  }
}
