import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

import { createElement } from "react";
import { renderToString } from "react-dom/server";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { useSearchListReturn } = await import("../src/features/map/search/useSearchListReturn.ts");

// The app crashed on every picked result ("Maximum call stack size exceeded"):
// the hook kept the screen's context, where its own functions end up.
test("a picked result and a closed list reach the screen's own functions once", () => {
  const calls = [];
  const note = (name) => () => calls.push(name);
  const context = {
    activeHubId: "nearby",
    closeSpotGroup: note("closeSpotGroup"),
    closeTopicHub: note("closeTopicHub"),
    searchQuery: "rynek",
    selectSearchSuggestion: note("select"),
    setSearchExpanded: note("expand"),
    setSearchFocused: note("focus"),
    setSearchQuery: note("query"),
    spotGroup: null,
  };
  // As MapScreen wires it.
  const Screen = () => {
    Object.assign(context, useSearchListReturn(context));
    return null;
  };
  renderToString(createElement(Screen));
  context.selectSearchSuggestion({ kind: "place", id: "p", title: "Rynek", subtitle: "", coordinate: [17, 51] });
  context.closeTopicHub();
  context.closeSpotGroup();
  assert.deepEqual(calls, ["select", "closeTopicHub", "closeSpotGroup"]);
});
