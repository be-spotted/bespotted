import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const policyPath = path.join(root, ".file-size-policy.json");
const strict = process.argv.includes("--strict");

if (!existsSync(policyPath)) {
  console.error("Missing .file-size-policy.json");
  process.exit(1);
}

const policy = JSON.parse(readFileSync(policyPath, "utf8"));
const maxLines = Number(policy.maxLines ?? 500);
const warnLines = Number(policy.warnLines ?? 300);
const legacyAllow = policy.legacyAllow ?? {};
const ignore = policy.ignore ?? [];

const gitFiles = (args) => {
  const output = execFileSync("git", args, { cwd: root });
  return output
    .toString("utf8")
    .split("\0")
    .filter(Boolean)
    .map((file) => file.replaceAll("\\", "/"));
};

const tracked = gitFiles(["ls-files", "-z"]);
const untracked = policy.includeUntracked ? gitFiles(["ls-files", "--others", "--exclude-standard", "-z"]) : [];
const files = [...new Set([...tracked, ...untracked])].sort();

const matchesPattern = (file, pattern) => {
  if (pattern.startsWith("*.")) {
    return file.endsWith(pattern.slice(1));
  }
  if (pattern.endsWith("/")) {
    return file.startsWith(pattern);
  }
  return file === pattern;
};

const shouldIgnore = (file) => ignore.some((pattern) => matchesPattern(file, pattern));

const countLines = (file) => {
  const absolute = path.join(root, file);
  if (!existsSync(absolute) || !statSync(absolute).isFile()) {
    return 0;
  }
  const text = readFileSync(absolute, "utf8");
  if (text.length === 0) {
    return 0;
  }
  return text.endsWith("\n") ? text.split("\n").length - 1 : text.split("\n").length;
};

const failures = [];
const warnings = [];
const legacy = [];

for (const file of files) {
  if (shouldIgnore(file)) {
    continue;
  }

  const lines = countLines(file);
  const allowance = legacyAllow[file];

  if (allowance) {
    const allowedMax = Number(allowance.maxLines ?? maxLines);
    legacy.push({ file, lines, allowedMax, owner: allowance.owner, target: allowance.target });
    if (strict || lines > allowedMax) {
      failures.push({ file, lines, max: strict ? maxLines : allowedMax, reason: strict ? "legacy exception" : "legacy grew" });
    }
    continue;
  }

  if (lines > maxLines) {
    failures.push({ file, lines, max: maxLines, reason: "too large" });
    continue;
  }

  if (lines > warnLines) {
    warnings.push({ file, lines });
  }
}

if (warnings.length > 0) {
  console.log("Files above warning threshold:");
  for (const warning of warnings) {
    console.log(`- ${warning.file}: ${warning.lines} LOC`);
  }
}

if (legacy.length > 0) {
  console.log("Legacy large files allowed temporarily:");
  for (const item of legacy) {
    console.log(`- ${item.file}: ${item.lines}/${item.allowedMax} LOC, owner=${item.owner}`);
    console.log(`  target: ${item.target}`);
  }
}

if (failures.length > 0) {
  console.error("File size policy failed:");
  for (const failure of failures) {
    console.error(`- ${failure.file}: ${failure.lines}/${failure.max} LOC (${failure.reason})`);
  }
  process.exit(1);
}

console.log(`File size policy passed (${files.length} git-visible files checked).`);
