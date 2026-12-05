import { isIP } from "node:net";
import { spawnSync } from "node:child_process";

const CERTIFICATE_SHA256_PATTERN = /^[a-f0-9]{64}$/;
const PAGE_SIZE_16_KIB = 16_384n;

export function releaseSourcePolicyFailures({ branch, status, headOnMain }) {
  const failures = [];
  if (branch !== "production") {
    failures.push("Publishable Android artifacts must be built from the production branch.");
  }
  if (status.trim()) {
    failures.push("Publishable Android artifacts require a clean Git worktree.");
  }
  if (!headOnMain) {
    failures.push("The release commit must already be present in the local main branch.");
  }
  return failures;
}

export function readReleaseSourceState(root) {
  const git = (args, allowedStatuses = [0]) => {
    const result = spawnSync("git", args, {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 4 * 1024 * 1024,
    });
    if (result.error || !allowedStatuses.includes(result.status ?? -1)) {
      const detail = `${result.stderr ?? ""}${result.stdout ?? ""}`.trim();
      throw new Error(
        `Could not verify the Git source for a publishable Android build${detail ? `: ${detail}` : "."}`,
      );
    }
    return result;
  };

  const branch = git(["branch", "--show-current"]).stdout.trim();
  const status = git([
    "status",
    "--porcelain=v1",
    "--untracked-files=all",
  ]).stdout;
  const mainAncestor = git(
    ["merge-base", "--is-ancestor", "HEAD", "main"],
    [0, 1],
  );
  return {
    branch,
    status,
    headOnMain: mainAncestor.status === 0,
  };
}

export function normalizeCertificateSha256(value) {
  if (typeof value !== "string") return null;
  const normalized = value.trim().replaceAll(":", "").toLowerCase();
  return CERTIFICATE_SHA256_PATTERN.test(normalized) ? normalized : null;
}

export function parseCertificateSha256(details) {
  const match = details.match(/\bSHA256:\s*([a-f0-9:]{64,95})/i);
  return normalizeCertificateSha256(match?.[1]);
}

export function certificatePolicyFailures({
  certificateDetails,
  expectedFingerprint,
  validationOnly,
}) {
  const failures = [];
  const actual = parseCertificateSha256(certificateDetails);
  const expected = normalizeCertificateSha256(expectedFingerprint);

  if (!actual) failures.push("Could not read the Android signing certificate SHA-256.");
  if (!validationOnly && !expectedFingerprint?.trim()) {
    failures.push(
      "Production Android release requires BESPOTTED_ANDROID_EXPECTED_CERT_SHA256.",
    );
  } else if (expectedFingerprint?.trim() && !expected) {
    failures.push("BESPOTTED_ANDROID_EXPECTED_CERT_SHA256 is not a valid SHA-256.");
  } else if (actual && expected && actual !== expected) {
    failures.push("Android release certificate SHA-256 does not match the expected value.");
  }

  const debugSigned = /\bCN=Android Debug\b/i.test(certificateDetails);
  if (debugSigned && !validationOnly) {
    failures.push(
      "Android release bundle is signed with the debug certificate. Configure the release keystore.",
    );
  }
  return { actual, debugSigned, failures };
}

export function parseBundletoolClasspath(output) {
  const prefix = "BESPOTTED_BUNDLETOOL_CLASSPATH=";
  const line = output
    .split(/\r?\n/)
    .find((candidate) => candidate.startsWith(prefix));
  return line?.slice(prefix.length).trim() || null;
}

export function has16KiBBundlePageAlignment(configOutput) {
  return /"alignment"\s*:\s*"PAGE_ALIGNMENT_16K"/.test(configOutput);
}

export function forbiddenAndroidArchiveEntries(listingOutput) {
  const expoUpdatesRootCertificate = "base/assets/expo-root.pem";
  return listingOutput
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .filter(
      (entry) =>
        entry !== expoUpdatesRootCertificate &&
        /(^|\/)(\.env(?:\.[^/]+)?|[^/]+\.(?:jks|keystore|p12|pfx|pem|key)|credentials\.json|google-services\.json)$/i.test(
          entry,
        ),
    );
}

export function isReservedOrPrivateHostname(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  const reservedNames = ["localhost", "example.com", "example.net", "example.org"];
  const reservedSuffixes = [".localhost", ".invalid", ".test", ".example"];
  if (
    reservedNames.some((name) => host === name || host.endsWith(`.${name}`)) ||
    reservedSuffixes.some((suffix) => host.endsWith(suffix))
  ) {
    return true;
  }
  if (isIP(host) === 6) {
    return (
      host === "::" ||
      host === "::1" ||
      /^(?:fc|fd|fe[89ab])/.test(host)
    );
  }
  if (isIP(host) !== 4) return false;
  const [a, b] = host.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

export function isSafePublicHttpsUrl(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === "https:" &&
      !parsed.username &&
      !parsed.password &&
      !isReservedOrPrivateHostname(parsed.hostname)
    );
  } catch {
    return false;
  }
}

export function native64BitLibraryEntries(listingOutput) {
  const entryPattern = /^[^/]+\/lib\/(?:arm64-v8a|x86_64)\/[^/]+\.so$/;
  return [
    ...new Set(
      listingOutput
        .split(/\r?\n/)
        .map((entry) => entry.trim())
        .filter((entry) => entryPattern.test(entry)),
    ),
  ];
}

const readU16 = (buffer, offset, littleEndian) =>
  littleEndian ? buffer.readUInt16LE(offset) : buffer.readUInt16BE(offset);
const readU32 = (buffer, offset, littleEndian) =>
  littleEndian ? buffer.readUInt32LE(offset) : buffer.readUInt32BE(offset);
const readU64 = (buffer, offset, littleEndian) =>
  littleEndian ? buffer.readBigUInt64LE(offset) : buffer.readBigUInt64BE(offset);

export function inspectElf64PageAlignment(buffer) {
  if (
    buffer.length < 64 ||
    buffer[0] !== 0x7f ||
    buffer.subarray(1, 4).toString("ascii") !== "ELF" ||
    buffer[4] !== 2
  ) {
    throw new Error("Expected a 64-bit ELF shared library.");
  }
  const littleEndian = buffer[5] === 1;
  if (!littleEndian && buffer[5] !== 2) {
    throw new Error("ELF shared library has an unsupported byte order.");
  }

  const programHeaderOffset = Number(readU64(buffer, 32, littleEndian));
  const programHeaderSize = readU16(buffer, 54, littleEndian);
  const programHeaderCount = readU16(buffer, 56, littleEndian);
  if (
    !Number.isSafeInteger(programHeaderOffset) ||
    programHeaderSize < 56 ||
    programHeaderCount === 0 ||
    programHeaderOffset + programHeaderSize * programHeaderCount > buffer.length
  ) {
    throw new Error("ELF shared library has an invalid program header table.");
  }

  const loadSegments = [];
  for (let index = 0; index < programHeaderCount; index += 1) {
    const offset = programHeaderOffset + index * programHeaderSize;
    if (readU32(buffer, offset, littleEndian) !== 1) continue;
    loadSegments.push({
      fileOffset: readU64(buffer, offset + 8, littleEndian),
      virtualAddress: readU64(buffer, offset + 16, littleEndian),
      alignment: readU64(buffer, offset + 48, littleEndian),
    });
  }
  if (!loadSegments.length) {
    throw new Error("ELF shared library has no loadable segments.");
  }

  const aligned = loadSegments.every(
    ({ alignment, fileOffset, virtualAddress }) =>
      alignment >= PAGE_SIZE_16_KIB &&
      fileOffset % PAGE_SIZE_16_KIB === virtualAddress % PAGE_SIZE_16_KIB,
  );
  return { aligned, loadSegments };
}
