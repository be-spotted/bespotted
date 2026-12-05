import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { peopleLabel, placesLabel } = await import("../src/i18n/plural.ts");
const { COPY } = await import("../src/i18n/copy.ts");

test("Polish counts use the right form", () => {
  const cases = { 0: "miejsc", 1: "miejsce", 2: "miejsca", 4: "miejsca", 5: "miejsc", 12: "miejsc", 14: "miejsc", 22: "miejsca", 26: "miejsc", 112: "miejsc" };
  for (const [count, word] of Object.entries(cases)) {
    assert.equal(placesLabel(Number(count), COPY.pl), `${count} ${word}`);
  }
});

test("English counts use singular only for one", () => {
  assert.equal(peopleLabel(1, COPY.en), "1 person");
  assert.equal(peopleLabel(3, COPY.en), "3 people");
});
