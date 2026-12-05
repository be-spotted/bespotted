import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

// A colour literal in a component never changes with the theme (device test
// 2026-11-21 F02: post, profile and settings stayed black in light). Colours
// come from useUiTheme() or src/ui/tokens (fixedColors for the few that are
// the same in every theme).
const COLOUR = /#[0-9a-f]{3,8}\b|\brgba?\(|["'](white|black)["']/i;


const componentFiles = async (dir) => {
  const entries = await readdir(new URL(dir, root), { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".tsx"))
    .map((entry) => `${entry.parentPath.slice(new URL(".", root).pathname.length)}/${entry.name}`.replace(/^\/+/, ""))
    .filter((path) => !path.startsWith("src/ui/gallery/"));
};

test("native component files take every colour from the theme or a token", async () => {
  const files = await componentFiles("src/");
  assert.ok(files.length > 100, `found ${files.length} component files`);
  const offenders = [];
  for (const path of files) {
    const lines = (await readFile(new URL(path, root), "utf8")).split("\n");
    lines.forEach((line, at) => {
      if (/^\s*\/\//.test(line)) return;
      if (COLOUR.test(line)) offenders.push(`${path}:${at + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(offenders, []);
});
