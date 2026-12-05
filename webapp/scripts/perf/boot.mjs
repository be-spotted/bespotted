// Measures page loads of the web app: cold (empty cache) and warm (second
// visit), on a phone and a desktop viewport, throttled and not. See
// docs/PERFORMANCE.md for the budgets and how to run it.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { caseTag, markdownTable, measureCase, METRIC_COLUMNS, NETWORK_COLUMNS, summarize } from "./bootRun.mjs";

const { values: args } = parseArgs({
  options: {
    url: { type: "string", default: "https://app.be-spotted.org/" },
    web: { type: "string" },
    viewport: { type: "string", default: "phone,desktop" },
    throttle: { type: "string", default: "on,off" },
    auth: { type: "string", default: "guest" },
    runs: { type: "string", default: "3" },
    out: { type: "string", default: "perf-results" },
  },
});

const outDir = path.resolve(args.out);
mkdirSync(outDir, { recursive: true });
const rows = [];
for (const signedIn of args.auth.split(",").map((a) => a === "team")) {
  for (const viewport of args.viewport.split(",")) {
    for (const throttled of args.throttle.split(",").map((t) => t === "on")) {
      const tag = caseTag({ viewport, throttled, signedIn });
      const results = await measureCase({
        url: args.url, web: args.web, viewport, throttled, signedIn, runs: Number(args.runs), outFile: path.join(outDir, `${tag}.json`),
      });
      for (const state of ["cold", "warm"]) {
        const row = { case: `${tag} ${state}`, ...summarize(results[state]) };
        rows.push(row);
        console.log(JSON.stringify(row));
      }
    }
  }
}
const table = markdownTable(["case", ...METRIC_COLUMNS, ...NETWORK_COLUMNS], rows);
writeFileSync(path.join(outDir, "summary.md"), `${table}\n`);
console.log(`\n${table}`);
