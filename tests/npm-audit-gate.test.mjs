import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { evaluateAudit, parseAuditOutput } from "../scripts/check-npm-audit.mjs";

const imageFinding = {
  severity: "high",
  via: [
    "metro",
    {
      url: "https://github.com/advisories/GHSA-w3rx-r6r6-pgpr",
      title: "image-size: ICNS parser allows denial of service",
    },
    {
      url: "https://github.com/advisories/GHSA-5p2g-fcmc-qvqq",
      title: "image-size: JXL and HEIF parsers allow denial of service",
    },
  ],
};

test("build-time image-size findings are the only allowed exception", () => {
  assert.deepEqual(
    evaluateAudit({ vulnerabilities: { "image-size": imageFinding } }),
    [],
  );
  assert.deepEqual(
    evaluateAudit({
      vulnerabilities: {
        metro: { severity: "high", via: ["image-size"] },
      },
    }),
    [],
  );
});

test("any other high finding still blocks the gate", () => {
  const failures = evaluateAudit({
    vulnerabilities: {
      "image-size": imageFinding,
      leftpad: {
        severity: "high",
        via: [
          {
            url: "https://github.com/advisories/GHSA-leftpad-example",
            title: "leftpad denial of service",
          },
        ],
      },
    },
  });
  assert.equal(failures.length, 1);
  assert.equal(failures[0].name, "leftpad");
});

test("cascade entries without an own advisory follow the root verdict", () => {
  assert.deepEqual(
    evaluateAudit({
      vulnerabilities: {
        other: { severity: "high", via: ["image-size"] },
      },
    }),
    [],
  );
});

test("a new advisory on image-size still blocks the gate", () => {
  const failures = evaluateAudit({
    vulnerabilities: {
      "image-size": {
        severity: "high",
        via: [
          {
            url: "https://github.com/advisories/GHSA-fake-new-advisory",
            title: " hypothetical future issue",
          },
        ],
      },
    },
  });
  assert.equal(failures.length, 1);
});

test("the build-time picomatch ReDoS advisory is allowed", () => {
  assert.deepEqual(
    evaluateAudit({
      vulnerabilities: {
        picomatch: {
          severity: "high",
          via: [
            {
              url: "https://github.com/advisories/GHSA-fc5q-39xc-vjpf",
              title: "picomatch vulnerable to ReDoS through single-branch repeated extglobs",
            },
          ],
        },
        vite: { severity: "high", via: ["picomatch", "tinyglobby"] },
      },
    }),
    [],
  );
});

test("a failed npm audit run fails the gate instead of passing", () => {
  const networkError = {
    status: 1,
    stdout: JSON.stringify({
      message: "request to https://registry.npmjs.org failed, reason: ECONNREFUSED",
      error: { summary: "", detail: "" },
    }),
  };
  assert.match(parseAuditOutput(networkError).error, /ECONNREFUSED/);
  assert.ok(parseAuditOutput({ status: 1, stdout: "" }).error);
  assert.ok(parseAuditOutput({ status: 0, stdout: "{}" }).error);
  assert.ok(
    parseAuditOutput({ status: null, signal: "SIGKILL", stdout: "" }).error,
  );
  assert.ok(
    parseAuditOutput({ error: new Error("spawnSync npm ENOENT"), status: null })
      .error,
  );
});

test("a real audit report with findings still parses", () => {
  const report = {
    auditReportVersion: 2,
    vulnerabilities: { "image-size": imageFinding },
    metadata: { vulnerabilities: { high: 1 } },
  };
  const parsed = parseAuditOutput({
    status: 1,
    stdout: JSON.stringify(report),
  });
  assert.equal(parsed.error, undefined);
  assert.deepEqual(evaluateAudit(parsed.report), []);
});

test("check:audit script is wired through the exception filter", () => {
  const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(
    packageJson.scripts["check:audit"],
    "node scripts/check-npm-audit.mjs",
  );
});
