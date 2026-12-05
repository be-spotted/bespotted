import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import process from "node:process";

const root = process.cwd();
const buildScript = resolve(root, "scripts", "build-android-production.mjs");

const result = spawnSync("node", [buildScript], {
  cwd: root,
  env: {
    ...process.env,
    BESPOTTED_IGNORE_LOCAL_ENV: "1",
    BESPOTTED_PRODUCTION_RELEASE: "0",
    BESPOTTED_QA_RELEASE: "1",
    BESPOTTED_PERFORMANCE_BUILD: "0",
    NODE_ENV: "production",
  },
  stdio: "inherit",
  shell: process.platform === "win32",
});

if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
