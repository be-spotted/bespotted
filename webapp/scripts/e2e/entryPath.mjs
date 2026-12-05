// The path a new person walks, in a real browser at a phone viewport, against
// local builds only. Nothing here reaches production, Clerk, Google or
// PostHog: scripts/e2e/network.mjs stops every request.
//   CHROMIUM=... node scripts/e2e/entryPath.mjs [--builds <dir>]
// `--builds <dir>` keeps the two builds there and reuses them on the next run.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { buildApp, serve } from "./builds.mjs";
import { demoScenario } from "./demoScenario.mjs";
import { guestScenarios } from "./guestScenarios.mjs";
import { openPage, StepError } from "./page.mjs";

// A hung browser must not hold a CI runner: the whole run has one hard limit.
const RUN_LIMIT_MS = 4 * 60_000;

const buildsArg = process.argv.indexOf("--builds");
const keptBuilds = buildsArg === -1 ? null : path.resolve(process.argv[buildsArg + 1] ?? "");
const buildDir = keptBuilds ?? mkdtempSync(path.join(tmpdir(), "bespotted-e2e-"));
const scenarios = [...guestScenarios, demoScenario];
const cleanups = [];
const indent = (text) => text.replace(/^/gm, "    ");

async function runScenario(scenario, origin) {
  console.log(`\n${scenario.name}`);
  const page = await openPage({ origin, userAgent: scenario.userAgent, routes: scenario.routes() });
  cleanups.push(page.close);
  const pageErrors = [];
  page.session.on("Runtime.exceptionThrown", ({ exceptionDetails }) =>
    pageErrors.push(exceptionDetails.exception?.description ?? exceptionDetails.text),
  );
  let current = `open ${scenario.path}`;
  const step = async (name, run) => {
    current = name;
    const started = Date.now();
    await run();
    console.log(`  ok    ${name} (${Date.now() - started} ms)`);
  };
  try {
    await page.goto(scenario.path);
    await scenario.run(page, step);
    await step("no request left the machine", async () => {
      if (page.network.refused.length) await page.fail(`Refused requests:\n${page.network.refused.join("\n")}`);
    });
    return true;
  } catch (error) {
    const detail = error instanceof StepError ? error.message : `${error.stack ?? error}\n${await page.screen()}`;
    console.log(`  FAIL  ${current}\n${indent(detail)}`);
    if (pageErrors.length) console.log(indent(`errors in the page:\n${pageErrors.slice(0, 5).join("\n")}`));
    if (page.network.refused.length) console.log(indent(`refused requests:\n${page.network.refused.slice(0, 5).join("\n")}`));
    return false;
  } finally {
    page.close();
  }
}

const cleanUp = () => {
  for (const cleanup of cleanups.splice(0)) {
    try {
      cleanup();
    } catch {}
  }
  if (!keptBuilds) rmSync(buildDir, { recursive: true, force: true });
};

// A cancelled CI run signals node, and without this the builds and browser
// profiles would stay in the runner's temp directory.
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    cleanUp();
    process.exit(1);
  });
}

const limit = setTimeout(() => {
  console.log(`\nFAIL  the run took over ${RUN_LIMIT_MS / 60_000} minutes and was stopped`);
  cleanUp();
  process.exit(1);
}, RUN_LIMIT_MS);

const started = Date.now();
const failed = [];
try {
  const origins = {};
  for (const name of ["guest", "demo"]) {
    const server = await serve(await buildApp(name, buildDir, { reuse: keptBuilds !== null }));
    cleanups.push(server.stop);
    origins[name] = server.origin;
  }
  console.log(`builds ready after ${Math.round((Date.now() - started) / 1000)} s`);
  for (const scenario of scenarios) {
    if (!(await runScenario(scenario, origins[scenario.build]))) failed.push(scenario.name);
  }
} finally {
  clearTimeout(limit);
  cleanUp();
}
const seconds = Math.round((Date.now() - started) / 1000);
console.log(failed.length ? `\n${failed.length} of ${scenarios.length} scenarios failed in ${seconds} s: ${failed.join(", ")}` : `\nall ${scenarios.length} scenarios passed in ${seconds} s`);
process.exit(failed.length ? 1 : 0);
