import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { searchScope } = await import("../src/features/map/search/searchScope.ts");

test("plain queries keep places, spots and profiles on the trimmed text", () => {
  const scope = searchScope("  kawa na rogu ");
  assert.equal(scope.peopleOnly, false);
  assert.equal(scope.generalQuery, "kawa na rogu");
  assert.equal(scope.profilePhrase, "kawa na rogu");
  assert.equal(scope.panelOpen, true);
  assert.equal(scope.emptyEligible, true);
});

test("a leading @ means people only and is stripped from the profile phrase", () => {
  const scope = searchScope("@Ala");
  assert.equal(scope.peopleOnly, true);
  assert.equal(scope.generalQuery, "");
  assert.equal(scope.profilePhrase, "Ala");
  assert.equal(scope.panelOpen, true);
  assert.equal(scope.emptyEligible, true);
});

test("leading whitespace, repeated @ and a space after @ are normalized", () => {
  assert.equal(searchScope("   @ala  ").profilePhrase, "ala");
  assert.equal(searchScope("@@ala").profilePhrase, "ala");
  assert.equal(searchScope("@ ala").profilePhrase, "ala");
  assert.equal(searchScope("  @ala").peopleOnly, true);
  assert.equal(searchScope("  @ala").generalQuery, "");
});

test("a bare @ or a one letter phrase sends nothing and opens no panel", () => {
  for (const query of ["@", "  @  ", "@@", "@a"]) {
    const scope = searchScope(query);
    assert.equal(scope.peopleOnly, true);
    assert.equal(scope.generalQuery, "");
    assert.ok(scope.profilePhrase.length < 2);
    assert.equal(scope.panelOpen, false);
    assert.equal(scope.emptyEligible, false);
  }
});

test("an @ inside the text is not people only and stays untouched", () => {
  const scope = searchScope("ala@kawa");
  assert.equal(scope.peopleOnly, false);
  assert.equal(scope.generalQuery, "ala@kawa");
  assert.equal(scope.profilePhrase, "ala@kawa");
  assert.equal(searchScope("kawa @ala").peopleOnly, false);
});

test("an empty query is inert", () => {
  const scope = searchScope("   ");
  assert.equal(scope.peopleOnly, false);
  assert.equal(scope.generalQuery, "");
  assert.equal(scope.panelOpen, false);
  assert.equal(scope.emptyEligible, false);
});
