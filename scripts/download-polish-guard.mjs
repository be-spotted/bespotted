#!/usr/bin/env node

import { createHash } from "node:crypto";
import {
  chmod,
  mkdir,
  open,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const MODEL_REPOSITORY = "speakleash/Bielik-Guard-0.1B-v1.1";
const MODEL_REVISION = "8667df307bf9cdee6bce78919d10f8c18c2cf53e";
const DEFAULT_DESTINATION = `/opt/bespotted/models/bielik-guard-0.1B-v1.1/${MODEL_REVISION}`;
const EXPECTED_FILES = [
  "config.json",
  "model.safetensors",
  "special_tokens_map.json",
  "tokenizer.json",
  "tokenizer_config.json",
];
const MANIFEST_FILE = "MODEL_MANIFEST.json";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(scriptDirectory, "..");

function usage() {
  console.log(`Usage:
  HF_TOKEN=... node scripts/download-polish-guard.mjs [--destination PATH]
  node scripts/download-polish-guard.mjs --verify-only [--destination PATH]

The model revision is pinned to ${MODEL_REVISION}.`);
}

function parseArguments(argv) {
  let destination = process.env.POLISH_GUARD_MODEL_PATH || DEFAULT_DESTINATION;
  let verifyOnly = false;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--help" || argument === "-h") return { help: true };
    if (argument === "--verify-only") {
      verifyOnly = true;
      continue;
    }
    if (argument === "--destination") {
      destination = argv[index + 1];
      index += 1;
      if (!destination) throw new Error("--destination requires a path");
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }
  return { destination: resolve(destination), help: false, verifyOnly };
}

function assertOutsideRepository(destination) {
  const pathFromRepository = relative(repositoryRoot, destination);
  if (
    pathFromRepository === "" ||
    (!pathFromRepository.startsWith(`..${sep}`) && pathFromRepository !== "..")
  ) {
    throw new Error("The model destination must be outside the Git repository");
  }
}

async function sha256File(path) {
  const handle = await open(path, "r");
  const hash = createHash("sha256");
  try {
    for await (const chunk of handle.createReadStream()) hash.update(chunk);
  } finally {
    await handle.close();
  }
  return hash.digest("hex");
}

async function verifyInstalledModel(destination) {
  const manifestPath = resolve(destination, MANIFEST_FILE);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  if (
    manifest.repository !== MODEL_REPOSITORY ||
    manifest.revision !== MODEL_REVISION
  ) {
    throw new Error("The installed model manifest has an unexpected repository or revision");
  }
  const names = Object.keys(manifest.files || {}).sort();
  if (JSON.stringify(names) !== JSON.stringify([...EXPECTED_FILES].sort())) {
    throw new Error("The installed model manifest has an unexpected file list");
  }
  for (const fileName of EXPECTED_FILES) {
    const path = resolve(destination, fileName);
    const fileStat = await stat(path);
    const expected = manifest.files[fileName];
    if (!fileStat.isFile() || fileStat.size !== expected.size) {
      throw new Error(`Model file has an unexpected size: ${fileName}`);
    }
    if ((await sha256File(path)) !== expected.sha256) {
      throw new Error(`Model file failed SHA-256 verification: ${fileName}`);
    }
  }
  return manifest;
}

async function fetchModelTree(token) {
  const url = new URL(
    `https://huggingface.co/api/models/${MODEL_REPOSITORY}/tree/${MODEL_REVISION}`,
  );
  url.searchParams.set("recursive", "true");
  url.searchParams.set("expand", "true");
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw new Error(
      `Hugging Face model metadata request failed with HTTP ${response.status}. Confirm gated access and token permissions.`,
    );
  }
  const tree = await response.json();
  if (!Array.isArray(tree)) throw new Error("Hugging Face returned invalid model metadata");
  const files = new Map(tree.map((entry) => [entry.path, entry]));
  for (const expected of EXPECTED_FILES) {
    const entry = files.get(expected);
    if (!entry || entry.type === "directory" || !Number.isSafeInteger(entry.size)) {
      throw new Error(`Pinned model revision is missing expected file: ${expected}`);
    }
    const sourceDigest = entry.lfs?.oid || entry.oid;
    if (!sourceDigest || /\*/.test(sourceDigest)) {
      throw new Error(`Source checksum is unavailable for: ${expected}`);
    }
  }
  return EXPECTED_FILES.map((path) => files.get(path));
}

async function downloadFile(entry, destination, token) {
  const url = `https://huggingface.co/${MODEL_REPOSITORY}/resolve/${MODEL_REVISION}/${encodeURIComponent(entry.path)}?download=true`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    redirect: "follow",
  });
  if (!response.ok || !response.body) {
    throw new Error(`Model download failed for ${entry.path} with HTTP ${response.status}`);
  }

  const output = await open(destination, "wx", 0o600);
  const sha256 = createHash("sha256");
  const gitSha1 = createHash("sha1");
  gitSha1.update(`blob ${entry.size}\0`);
  let size = 0;
  try {
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      sha256.update(chunk);
      gitSha1.update(chunk);
      await output.write(chunk);
    }
  } finally {
    await output.close();
  }
  if (size !== entry.size) throw new Error(`Downloaded size mismatch for ${entry.path}`);

  const sourceDigest = (entry.lfs?.oid || entry.oid).replace(/^sha256:/, "");
  const calculatedSourceDigest = entry.lfs ? sha256.copy().digest("hex") : gitSha1.digest("hex");
  if (calculatedSourceDigest !== sourceDigest) {
    throw new Error(`Source checksum mismatch for ${entry.path}`);
  }
  const digest = sha256.digest("hex");
  await chmod(destination, 0o444);
  return { sha256: digest, size };
}

async function downloadModel(destination, token) {
  try {
    await verifyInstalledModel(destination);
    console.log(`Verified existing model at ${destination}`);
    return;
  } catch (error) {
    if (error?.code !== "ENOENT") {
      throw new Error(
        `Destination exists but is not a valid pinned model: ${destination}. Remove it manually after inspection.`,
      );
    }
  }

  const entries = await fetchModelTree(token);
  const temporary = `${destination}.partial-${process.pid}`;
  await mkdir(dirname(destination), { recursive: true, mode: 0o755 });
  await rm(temporary, { force: true, recursive: true });
  await mkdir(temporary, { mode: 0o700 });
  const files = {};
  try {
    for (const entry of entries) {
      console.log(`Downloading ${entry.path} (${entry.size} bytes)`);
      files[entry.path] = await downloadFile(
        entry,
        resolve(temporary, entry.path),
        token,
      );
    }
    await writeFile(
      resolve(temporary, MANIFEST_FILE),
      `${JSON.stringify(
        {
          repository: MODEL_REPOSITORY,
          revision: MODEL_REVISION,
          files,
        },
        null,
        2,
      )}\n`,
      { mode: 0o444 },
    );
    await chmod(temporary, 0o555);
    await rename(temporary, destination);
  } catch (error) {
    await rm(temporary, { force: true, recursive: true });
    throw error;
  }
  await verifyInstalledModel(destination);
  console.log(`Downloaded and verified pinned model at ${destination}`);
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  if (options.help) return usage();
  assertOutsideRepository(options.destination);
  if (options.verifyOnly) {
    await verifyInstalledModel(options.destination);
    console.log(`Verified pinned model at ${options.destination}`);
    return;
  }
  const token = process.env.HF_TOKEN?.trim();
  if (!token) throw new Error("HF_TOKEN is required for the gated model download");
  await downloadModel(options.destination, token);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Model download failed");
  process.exitCode = 1;
});
