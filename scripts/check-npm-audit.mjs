#!/usr/bin/env node
// npm audit gate with documented, narrowly scoped exceptions.
//
// 1. image-size <=2.0.2 is flagged high (GHSA-w3rx-r6r6-pgpr ICNS,
//    GHSA-5p2g-fcmc-qvqq JXL/HEIF, both denial of service in image parsing).
// 2. node-forge <=1.4.0 is flagged high (GHSA-86w9-cpqp-85rv RSA PKCS#1 v1.5
//    signature verification) with no fixed version released yet. It is
//    reachable only through @expo/code-signing-certificates / @expo/cli, i.e.
//    the build-time code-signing chain on the developer/CI machine, never
//    inside the shipped Android artifact.
// 3. braces <=3.0.3 is flagged high (GHSA-vfj7-8cjw-p6xm stack exhaustion in
//    deeply nested patterns) with no fixed version released yet. It is
//    reachable only through micromatch in the Metro bundler chain, which runs
//    at build time over the repo's own committed assets.
// 4. picomatch (all versions) is flagged high (GHSA-fc5q-39xc-vjpf ReDoS
//    through repeated extglobs) with no fixed version released yet. It is
//    reachable only through build tools matching the repo's own globs: Expo
//    CLI, Metro and React Native codegen at the root, Vite (a dev dependency)
//    in the web app and the admin panel, whose CI also runs a plain
//    `npm audit --omit=dev` so their shipped dependencies get no exceptions.
// It is never shipped inside the Android artifact: the native bundle
// contains compiled JS and copied assets, not the Node bundler.
// Forcing image-size 2.x via overrides breaks Metro 0.84, which passes a
// file path while v2 requires a Uint8Array, so the override is not a viable
// fix. Any high/critical finding outside these exact scopes still fails.
import { spawnSync } from "node:child_process";

const ALLOWED_URLS = new Set([
  "https://github.com/advisories/GHSA-w3rx-r6r6-pgpr",
  "https://github.com/advisories/GHSA-5p2g-fcmc-qvqq",
  "https://github.com/advisories/GHSA-86w9-cpqp-85rv",
  "https://github.com/advisories/GHSA-vfj7-8cjw-p6xm",
  "https://github.com/advisories/GHSA-fc5q-39xc-vjpf",
]);
const ALLOWED_PACKAGES = new Set([
  "image-size",
  "metro",
  "metro-config",
  "metro-transform-worker",
  "@expo/metro",
  "node-forge",
  "braces",
  "picomatch",
]);

export function evaluateAudit(report) {
  const vulnerabilities = report?.vulnerabilities ?? {};
  const failures = [];
  for (const [name, entry] of Object.entries(vulnerabilities)) {
    if (entry?.severity !== "high" && entry?.severity !== "critical") continue;
    // Entries whose `via` holds only dependency names are cascades: they carry
    // no advisory of their own and inherit the verdict of the root advisory.
    // The gate judges exact advisory URLs, so only root advisories are scored.
    const advisories = (entry.via ?? []).filter(
      (via) => typeof via === "object" && via.url,
    );
    if (advisories.length === 0) continue;
    const urls = advisories.map((via) => via.url);
    const packageAllowed = ALLOWED_PACKAGES.has(name);
    const advisoriesAllowed = urls.every((url) => ALLOWED_URLS.has(url));
    if (!packageAllowed || !advisoriesAllowed) {
      failures.push({ name, severity: entry.severity, urls });
    }
  }
  return failures;
}

// npm audit exits non-zero whenever it finds anything, so the exit code alone
// cannot tell a finding from a registry or network failure. A report without
// auditReportVersion or metadata means npm never produced an audit.
export function parseAuditOutput(result) {
  if (result.error || result.status === null) {
    return { error: `npm audit could not run: ${result.error?.message ?? `signal ${result.signal}`}` };
  }
  let report;
  try {
    report = JSON.parse(result.stdout ?? "");
  } catch {
    return { error: "Could not parse `npm audit --json` output." };
  }
  if (!report?.auditReportVersion || typeof report.metadata !== "object" || report.metadata === null) {
    const reason = report?.error?.summary || report?.message || "no audit report";
    return { error: `npm audit did not produce a report: ${reason}` };
  }
  return { report };
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === `file://${process.argv[1]}`;
if (invokedDirectly) {
  const result = spawnSync("npm", ["audit", "--json"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const { report, error } = parseAuditOutput(result);
  if (error) {
    console.error(error);
    if (result.stderr) console.error(result.stderr.trim());
    process.exit(1);
  }
  const failures = evaluateAudit(report);
  if (failures.length > 0) {
    console.error("npm audit found blocking high/critical findings:");
    for (const failure of failures) {
      console.error(
        `- ${failure.name} (${failure.severity}): ${failure.urls.join(", ") || "no advisory URL"}`,
      );
    }
    process.exit(1);
  }
  console.log(
    "npm audit: no blocking high/critical findings (only the documented build-time exceptions, if present).",
  );
}
