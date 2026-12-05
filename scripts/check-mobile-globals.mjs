#!/usr/bin/env node
// The Expo tsconfig includes the DOM lib, so a browser global such as
// `Clipboard` type-checks in app code and then throws in Hermes. This runs the
// type check without DOM and fails only on names that do not exist.
import { spawnSync } from "node:child_process";

const UNDECLARED = /error TS(2304|2552|18004):/;

const result = spawnSync(
  "npx",
  ["tsc", "--noEmit", "--lib", "esnext", "--pretty", "false"],
  { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
);
if (result.error) {
  console.error(`Could not run tsc: ${result.error.message}`);
  process.exit(1);
}
const output = `${result.stdout}${result.stderr}`;
// Option and config errors stop tsc before it checks any file.
const configError = /^error TS\d+:/m.test(output);
if (configError || (result.status !== 0 && !output.includes("error TS"))) {
  console.error(output || "tsc failed without diagnostics.");
  process.exit(1);
}
const failures = output.split("\n").filter((line) => UNDECLARED.test(line));
if (failures.length > 0) {
  console.error("App code uses names that do not exist in React Native:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("No browser-only globals in app code.");
