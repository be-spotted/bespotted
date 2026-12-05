import assert from "node:assert/strict";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { suggestionView } = await import(
  new URL("../src/features/map/search/searchSuggestionView.ts", import.meta.url).href
);

const row = (id) => ({ kind: "place", id, title: id });
const old = [row("wroclaw"), row("wronki")];
const fresh = [row("wroclaw glowny")];
const answer = (items, extra = {}) => ({ items, pending: false, emptyEligible: true, waitedOut: false, ...extra });

test("an answered query shows its rows", () => {
  assert.deepEqual(suggestionView(old, answer(fresh)), { items: fresh, stale: false, showEmpty: false, showLoading: false });
});

test("a pending query keeps the last answered rows, with no empty text or loading row", () => {
  const view = suggestionView(old, answer([], { pending: true }));
  assert.equal(view.items, old);
  assert.equal(view.stale, true);
  assert.equal(view.showEmpty, false);
  assert.equal(view.showLoading, false);
});

test("the empty text shows only once the query is answered", () => {
  assert.equal(suggestionView(old, answer([], { pending: true })).showEmpty, false);
  assert.equal(suggestionView([], answer([], { pending: true })).showEmpty, false);
  assert.equal(suggestionView(old, answer([])).showEmpty, true);
  assert.equal(suggestionView(old, answer([], { emptyEligible: false })).showEmpty, false);
});

test("a first query with nothing to keep shows the known rows and the loading row after them", () => {
  assert.deepEqual(suggestionView([], answer(fresh, { pending: true })), {
    items: fresh,
    stale: false,
    showEmpty: false,
    showLoading: true,
  });
});

test("a query that waited too long shows what is known with the loading row after it", () => {
  assert.deepEqual(suggestionView(old, answer(fresh, { pending: true, waitedOut: true })), {
    items: fresh,
    stale: false,
    showEmpty: false,
    showLoading: true,
  });
});
