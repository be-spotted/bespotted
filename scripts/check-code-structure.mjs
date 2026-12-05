import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const budgetPath = path.join(root, ".code-structure-budget.json");
const update = process.argv.includes("--update");
const budget = JSON.parse(readFileSync(budgetPath, "utf8"));
if (!update && (!Number.isInteger(budget.tsNocheckFiles) || !Number.isInteger(budget.explicitAny) || !Array.isArray(budget.numberedFiles))) {
  console.error(".code-structure-budget.json needs tsNocheckFiles, explicitAny (integers) and numberedFiles (array).");
  process.exit(1);
}

const listArgs = update ? ["ls-files", "-z", "--cached"] : ["ls-files", "-z", "--cached", "--others", "--exclude-standard"];
const sourceFiles = execFileSync("git", [...listArgs, "src", "webapp/src", "admin/src"], { cwd: root })
  .toString("utf8")
  .split("\0")
  .filter((file) => /\.(ts|tsx|js|jsx|mjs)$/.test(file))
  .sort();

const read = (file) => {
  try {
    return readFileSync(path.join(root, file), "utf8");
  } catch {
    return "";
  }
};

const numberedName = /(^|\/)[^/]*(controller|section|part|hook|sheet|screen|panel|view|step|context)s?[0-9]+[^/]*\.(ts|tsx|js|jsx|mjs)$/i;
const explicitAny = /:\s*any\b|\bas any\b|<\s*any\s*[,>]|,\s*any\s*>|(?<![\w$])any\[\]/g;
const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

const measured = { tsNocheckFiles: 0, explicitAny: 0, numberedFiles: [] };
for (const file of sourceFiles) {
  const text = read(file);
  if (/^\s*\/\/\s*@ts-nocheck/m.test(text)) measured.tsNocheckFiles += 1;
  measured.explicitAny += stripComments(text).match(explicitAny)?.length ?? 0;
  if (numberedName.test(file)) measured.numberedFiles.push(file);
}

if (update) {
  writeFileSync(budgetPath, `${JSON.stringify(measured, null, 2)}\n`);
  console.log("Updated .code-structure-budget.json", measured.tsNocheckFiles, measured.explicitAny, measured.numberedFiles.length);
  process.exit(0);
}

const failures = [];
const lowered = [];
const ratchet = (key, label) => {
  if (measured[key] > budget[key]) failures.push(`${label}: ${measured[key]} > budget ${budget[key]}. Do not add new ones.`);
  if (measured[key] < budget[key]) lowered.push(`${label}: ${measured[key]} < budget ${budget[key]}.`);
};
ratchet("tsNocheckFiles", "Files with @ts-nocheck");
ratchet("explicitAny", "Explicit `any` uses");

const allowedNumbered = new Set(budget.numberedFiles);
for (const file of measured.numberedFiles) {
  if (!allowedNumbered.has(file)) failures.push(`${file}: numbered file names (Controller1, Section2) are not allowed. Name the file after what it owns.`);
}
for (const file of budget.numberedFiles) {
  if (!measured.numberedFiles.includes(file)) lowered.push(`${file} is gone.`);
}

if (failures.length) {
  console.error("Code structure check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
if (lowered.length) {
  console.log("Notice: debt went down. Lock it in with `npm run check:code-structure -- --update` and commit the budget:");
  for (const line of lowered) console.log(`- ${line}`);
}
console.log(`Code structure OK: ${measured.tsNocheckFiles} @ts-nocheck files, ${measured.explicitAny} explicit any, ${measured.numberedFiles.length} legacy numbered files.`);
