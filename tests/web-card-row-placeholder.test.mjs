import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// docs/UI_GUIDELINES.md "Loading: paint once": the list kept under the card
// row must never show in the row's place while the first cards load.
test("the phone card row keeps its box while posts or cities load", () => {
  const feed = source("webapp/src/features/map/FeedSection.tsx");
  const mapState = feed.slice(feed.indexOf("{mapState ? ("), feed.indexOf(") : wide || topicOpen ? ("));
  assert.doesNotMatch(mapState, /loading \? null/);
  assert.match(mapState, /ctx\.mapCities \|\| ctx\.mapCitiesFailed \? \(\s*<CityCards/);
  assert.equal([...mapState.matchAll(/<CardRowPlaceholder /g)].length, 2);
  const placeholder = source("webapp/src/features/map/CardRowPlaceholder.tsx");
  assert.match(placeholder, /className=\{`feed-cards card-row-placeholder/);
  assert.match(placeholder, /className="feed-card"/);
});

test("the sign-in logo is not preloaded on every page load", () => {
  assert.doesNotMatch(source("webapp/index.html"), /google-g-logo/);
});
