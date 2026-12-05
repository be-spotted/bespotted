import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/location-hook/loader.mjs", import.meta.url);

globalThis.document ??= { activeElement: null };

const { createRoot } = await import("./support/location-hook/react.mjs");
const { useFeedRows } = await import(new URL("../webapp/src/features/map/useFeedRows.ts", import.meta.url).href);

const tick = async (rounds = 8) => {
  for (let i = 0; i < rounds; i += 1) await new Promise((resolve) => setImmediate(resolve));
};
const items = (...ids) => ids.map((id) => ({ id }));

// The phone map state shows cards, not the list, so the list element is not
// mounted while the map moves. Rows that left then must not come back as
// inert, stale rows when the list opens: taps on them did nothing.
test("rows that leave while the list is not mounted are dropped, not kept inert", async () => {
  const listRef = { current: null };
  let feed = items("a", "b", "c");
  const root = createRoot(() => useFeedRows(feed, listRef));
  root.render();
  await tick();

  feed = items("a", "d");
  root.render();
  await tick();
  feed = items("e");
  root.render();
  await tick();

  assert.deepEqual(
    root.out.map((row) => [row.id, row.phase]),
    [["e", "shown"]],
  );
  root.unmount();
});
