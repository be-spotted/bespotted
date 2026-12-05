import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const i18n = new URL("../src/i18n/", import.meta.url);
const { COPY } = await import("../src/i18n/copy.ts");
const parts = await Promise.all(
  readdirSync(i18n)
    .filter((name) => /^copy[A-Z]\w*\.ts$/.test(name))
    .map(async (name) => {
      const tables = Object.values(await import(new URL(name, i18n).href)).filter(
        (value) => value && typeof value === "object" && "pl" in value && "en" in value,
      );
      assert.equal(tables.length, 1, `${name} exports one copy table`);
      return { name, table: tables[0] };
    }),
);

test("no key sits in two copy files, so the merge order never hides a string", () => {
  for (const language of ["pl", "en"]) {
    const owner = new Map();
    for (const { name, table } of parts) {
      for (const key of Object.keys(table[language])) {
        assert.ok(!owner.has(key), `${language}.${key} is in ${owner.get(key)} and ${name}`);
        owner.set(key, name);
      }
    }
  }
});

test("COPY is exactly the copy files merged", () => {
  for (const language of ["pl", "en"]) {
    const merged = Object.assign({}, ...parts.map(({ table }) => table[language]));
    assert.deepEqual(COPY[language], merged);
  }
});
