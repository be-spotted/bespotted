import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

// The operator panel in admin/ must never be bundled into the user apps, so no
// file under the shared or web sources may import from it.
export const USER_SOURCE_DIRS = ["src", "webapp/src"];

const SPECIFIER =
  /\b(?:import|export)\s[^'"`;]*?\bfrom\s*["']([^"']+)["']|\bimport\s*["']([^"']+)["']|\b(?:import|require)\s*\(\s*["']([^"']+)["']\s*\)/g;

export function adminImports(file, text, root) {
  const found = [];
  const adminDir = path.join(root, "admin");
  for (const match of text.matchAll(SPECIFIER)) {
    const specifier = match[1] ?? match[2] ?? match[3];
    const relative = specifier.startsWith(".")
      ? path.relative(adminDir, path.resolve(root, path.dirname(file), specifier))
      : null;
    const intoAdmin =
      (relative !== null && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)) ||
      /^@?admin(\/|$)/.test(specifier) ||
      /(^|\/)admin\/src(\/|$)/.test(specifier);
    if (intoAdmin) found.push(specifier);
  }
  return found;
}

export function findAdminImports(root) {
  const files = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard", ...USER_SOURCE_DIRS],
    { cwd: root },
  )
    .toString("utf8")
    .split("\0")
    .filter((file) => /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(file));
  const failures = [];
  for (const file of files) {
    let text;
    try {
      text = readFileSync(path.join(root, file), "utf8");
    } catch {
      continue;
    }
    for (const specifier of adminImports(file, text, root)) failures.push(`${file}: ${specifier}`);
  }
  return failures;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const failures = findAdminImports(process.cwd());
  if (failures.length) {
    console.error("User app sources must not import the operator panel (admin/):");
    for (const failure of failures) console.error(`- ${failure}`);
    process.exit(1);
  }
  console.log(`Admin isolation OK: nothing under ${USER_SOURCE_DIRS.join(", ")} imports admin/.`);
}
