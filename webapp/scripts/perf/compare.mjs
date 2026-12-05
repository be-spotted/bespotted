// Compares two builds (each served by serveDist.mjs) under the same machine
// load: the runs alternate between them, one load pair at a time, so a busy
// machine slows both sides alike.
//   node scripts/perf/compare.mjs --before http://127.0.0.1:4181 --after http://127.0.0.1:4182
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { caseTag, markdownTable, measureCase, summarize } from "./bootRun.mjs";

const { values: args } = parseArgs({
  options: {
    url: { type: "string", default: "https://app.be-spotted.org/" },
    before: { type: "string" },
    after: { type: "string" },
    viewport: { type: "string", default: "phone,desktop" },
    throttle: { type: "string", default: "on" },
    auth: { type: "string", default: "guest" },
    rounds: { type: "string", default: "3" },
    out: { type: "string", default: "perf-compare" },
  },
});
if (!args.before || !args.after) throw new Error("Pass --before and --after (local build URLs).");

const KEYS = ["fcp", "splashGone", "feedRow", "mapPin", "tbtToFeed", "scriptKb"];
const outDir = path.resolve(args.out);
mkdirSync(outDir, { recursive: true });
const cases = [];
for (const signedIn of args.auth.split(",").map((a) => a === "team")) {
  for (const viewport of args.viewport.split(",")) {
    for (const throttled of args.throttle.split(",").map((t) => t === "on")) cases.push({ viewport, throttled, signedIn });
  }
}
const loads = new Map();
for (let round = 0; round < Number(args.rounds); round += 1) {
  for (const testCase of cases) {
    for (const side of ["before", "after"]) {
      const tag = caseTag(testCase);
      const results = await measureCase({
        ...testCase, url: args.url, web: args[side], runs: 1, outFile: path.join(outDir, `${tag}-${side}-${round + 1}.json`),
      });
      for (const state of ["cold", "warm"]) {
        const key = `${tag} ${state} ${side}`;
        loads.set(key, [...(loads.get(key) ?? []), ...results[state]]);
      }
      console.log(`round ${round + 1} ${tag} ${side} done`);
    }
  }
}
const rows = [];
for (const testCase of cases) {
  for (const state of ["cold", "warm"]) {
    const tag = `${caseTag(testCase)} ${state}`;
    const before = summarize(loads.get(`${tag} before`));
    const after = summarize(loads.get(`${tag} after`));
    const row = { case: tag };
    for (const key of KEYS) row[key] = `${before[key] ?? "-"} → ${after[key] ?? "-"}`;
    rows.push(row);
  }
}
const table = markdownTable(["case", ...KEYS], rows);
writeFileSync(path.join(outDir, "compare.md"), `${table}\n`);
console.log(`\n${table}`);
