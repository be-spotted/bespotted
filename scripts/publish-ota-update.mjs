import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import process from "node:process";

const [channel, ...messageParts] = process.argv.slice(2);
const message = messageParts.join(" ").trim();
const supportedChannels = new Set(["staging", "production"]);
const EAS_CLI_PACKAGE = "eas-cli@21.0.1";

if (!supportedChannels.has(channel) || !message) {
  console.error(
    'Usage: node scripts/publish-ota-update.mjs <staging|production> "message"',
  );
  process.exit(1);
}

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    encoding: "utf8",
    env: options.env ?? process.env,
    stdio: options.inherit ? "inherit" : "pipe",
    shell: process.platform === "win32",
  });
  if (result.error || result.status !== 0) {
    const detail = `${result.stderr ?? ""}${result.stdout ?? ""}`.trim();
    if (detail) console.error(detail);
    process.exit(result.status ?? 1);
  }
  return (result.stdout ?? "").trim();
};

const runEas = (args, options = {}) =>
  run("npx", ["--yes", EAS_CLI_PACKAGE, ...args], options);

const branch = run("git", ["branch", "--show-current"]);
const worktree = run("git", ["status", "--porcelain"]);
if (worktree) {
  console.error("OTA publication requires a clean worktree.");
  process.exit(1);
}
if (branch !== "production") {
  console.error("OTA updates may only be published from the production branch.");
  process.exit(1);
}

const privateKeyPath = process.env.BESPOTTED_OTA_PRIVATE_KEY_PATH?.trim();
if (!privateKeyPath || !existsSync(privateKeyPath)) {
  console.error(
    "Set BESPOTTED_OTA_PRIVATE_KEY_PATH to the OTA signing key. Builds reject unsigned updates.",
  );
  process.exit(1);
}

const baseCommit = process.env.BESPOTTED_OTA_BASE_COMMIT?.trim();
if (!baseCommit) {
  console.error(
    "Set BESPOTTED_OTA_BASE_COMMIT to the exact commit embedded in the installed Play build.",
  );
  process.exit(1);
}
run("git", ["merge-base", "--is-ancestor", baseCommit, "HEAD"]);

const changedFiles = run("git", [
  "diff",
  "--name-only",
  `${baseCommit}..HEAD`,
])
  .split(/\r?\n/)
  .filter(Boolean);
const nativeSensitive = changedFiles.filter((file) =>
  /^(?:app\.config\.ts|package(?:-lock)?\.json|plugins\/|android\/|ios\/)/.test(
    file,
  ),
);
if (nativeSensitive.length) {
  console.error(
    "OTA update contains native-runtime-sensitive changes and requires a new Play AAB:",
  );
  for (const file of nativeSensitive) console.error(`- ${file}`);
  process.exit(1);
}

if (channel === "staging") {
  const releaseEnv = {
    EXPO_PUBLIC_API_URL: "https://api.be-spotted.org",
    EXPO_PUBLIC_TILE_BASE_URL: "https://api.be-spotted.org/tiles",
    EXPO_PUBLIC_PLACE_SEARCH_URL: "https://photon.komoot.io/api",
    EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_Y2xlcmsuYmUtc3BvdHRlZC5vcmck",
    EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID:
      "769483508144-f96vv83ibbp5qpsse91lk38e0129fo47.apps.googleusercontent.com",
    EXPO_PUBLIC_POSTHOG_API_KEY:
      "phc_CXGcbdGuE8BuG4oMD4FZJebPzp9G2DLgmSp5gKmht6nX",
    EXPO_PUBLIC_POSTHOG_HOST: "https://eu.i.posthog.com",
    ...process.env,
    BESPOTTED_IGNORE_LOCAL_ENV: "1",
    BESPOTTED_PRODUCTION_RELEASE: "0",
    BESPOTTED_QA_RELEASE: "1",
    BESPOTTED_PERFORMANCE_BUILD: "0",
  };
  runEas(
    [
      "update",
      "--channel",
      channel,
      "--environment",
      "production",
      "--platform",
      "android",
      "--message",
      message,
      "--private-key-path",
      privateKeyPath,
      "--non-interactive",
    ],
    { env: releaseEnv, inherit: true },
  );
  process.exit(0);
}

const groupId = process.env.BESPOTTED_OTA_GROUP_ID?.trim();
if (!groupId) {
  console.error(
    "Set BESPOTTED_OTA_GROUP_ID to the exact staging update group tested on a compatible staging build.",
  );
  process.exit(1);
}
const updateView = JSON.parse(runEas(["update:view", groupId, "--json"]));
const commitHashes = new Set();
const collectCommitHashes = (value) => {
  if (!value || typeof value !== "object") return;
  if (typeof value.gitCommitHash === "string") {
    commitHashes.add(value.gitCommitHash);
  }
  for (const child of Object.values(value)) collectCommitHashes(child);
};
collectCommitHashes(updateView);
const head = run("git", ["rev-parse", "HEAD"]);
if (commitHashes.size !== 1 || !commitHashes.has(head)) {
  console.error(
    "The staging update group was not generated from the current production commit.",
  );
  process.exit(1);
}
const rolloutPercentage =
  process.env.BESPOTTED_OTA_ROLLOUT_PERCENTAGE?.trim() || "10";
if (!/^(?:[1-9]|[1-9][0-9]|100)$/.test(rolloutPercentage)) {
  console.error("BESPOTTED_OTA_ROLLOUT_PERCENTAGE must be an integer from 1 to 100.");
  process.exit(1);
}
runEas(
  [
    "update:republish",
    "--group",
    groupId,
    "--destination-channel",
    "production",
    "--platform",
    "android",
    "--rollout-percentage",
    rolloutPercentage,
    "--message",
    message,
    "--private-key-path",
    privateKeyPath,
    "--non-interactive",
  ],
  { inherit: true },
);
