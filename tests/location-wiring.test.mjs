import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = new URL("../", import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), "utf8");

const walk = (dir) =>
  readdirSync(join(root, dir)).flatMap((name) => {
    const path = `${dir}/${name}`;
    return statSync(join(root, path)).isDirectory() ? walk(path) : [path];
  });

test("mobile: the sheet, the explicit fix and the refresh are wired into the location hook", () => {
  const source = read("src/features/map/location/useMapLocation.ts") + read("src/features/map/feed/useSpotFeed.ts");
  assert.match(source, /sheetOpen: !!fullScreenOpen,/);
  assert.match(
    source,
    /onExplicitFix: \(next, \{ moveDraft \}\) => \{\s+setCenter\(next\);\s+setSearchedPlace\(null\);\s+if \(moveDraft\) setDraftCoordinate\(next\);/,
  );
  assert.match(source, /if \(!syncFeedAnchor\(\)\) void loadSpots\(false, true\);/);
  assert.match(source, /isFeedScrolled: \(\) => feedScrolledRef\.current,/);
});

test("mobile: feed, hubs and place search send the rounded positions", () => {
  const feed = read("src/features/map/feed/useSpotFeed.ts") + read("src/features/map/feed/useRemoteHubs.ts");
  const core = read("src/features/map/feed/feedLoad.ts") + read("src/features/map/feed/feedQueryKey.ts");
  assert.match(feed, /lat: feedPosition\[1\],\s+lng: feedPosition\[0\],/);
  assert.match(feed, /position: placeList \? null : feedPosition,/);
  assert.match(core, /const anchor = area\?\.center \?\? position \?\? INITIAL_CENTER;/);
  assert.match(core, /\{ lat: query\.anchor\[1\], lng: query\.anchor\[0\] \}/);
  assert.match(core, /feedPageCursor\(loaded, anchor\)/);
  assert.doesNotMatch(feed + core, /spotsRef\.current\.at\(-1\)/);
  assert.doesNotMatch(feed + core, /\buserPosition\[/);
  const search = read("src/features/map/search/usePlaceSearch.ts");
  assert.equal(search.match(/bias: searchBias \?\? readMapCenter\(center\)/g)?.length, 2);
  assert.doesNotMatch(search, /bias: userPosition/);
});

test("mobile: a spot opened, a group tapped and a pin drag cancel a pending fix", () => {
  const layer = read("src/features/map/view/MapLayerSection.tsx");
  const markers = read("src/features/map/view/MapPlacementMarkers.tsx");
  assert.match(
    read("src/features/map/view/useLevelPress.ts"),
    /onCameraMoveByTap\(action\.kind !== "group"\);\s+camera\.current\?\.easeTo\(/,
  );
  assert.match(layer, /onCameraMoveByTap: \(feedFollows\) => \{\s+noteLocationInteraction\(\);\s+if \(feedFollows\) mapView\.followNextMove\(\);/);
  assert.match(markers, /onDragStart=\{\(event\) => \{\s+noteLocationInteraction\(\);/);
  assert.match(markers, /noteLocationInteraction\(\);\s+onDraftDropped\(/);
  assert.match(layer, /onDraftDropped=\{\(next\) => \{\s+ctx\.setDraftCoordinateFromMap\(next\);/);
  assert.match(
    read("src/features/map/useShowPlaceOnMap.ts"),
    /noteLocationInteraction\(\);\s+Keyboard\.dismiss\(\);/,
  );
});

test("web: a gesture starting on the map cancels a pending fix", () => {
  assert.match(
    read("webapp/src/features/map/MapLayerSection.tsx"),
    /map\.on\("movestart", \(\) => \{\s+if \(moves\.byUser\(\)\) latest\.current\.ctx\.noteLocationInteraction\(\);/,
  );
  const controller = read("webapp/src/features/map/controller/useLocationController.ts");
  assert.match(
    controller,
    /epochRef\.current \+= 1;\s+\}, \[fullScreenOpen, placing\]\);/,
  );
});

test("web: the silent first fix is not exact, a locate tap is", () => {
  const controller = read("webapp/src/features/map/controller/useLocationController.ts");
  assert.match(controller, /setUserFix\(\(current\) => current \?\? \{ position: fix, exact: false \}\);/);
  const state = read("webapp/src/features/map/controller/useMapState.ts");
  assert.match(state, /return fix \? \{ position: fix, exact: false \} : null;/);
  assert.match(controller, /setUserFix\(\{ position: next, exact: true \}\);/);
  assert.equal(controller.match(/setUserFix\(/g)?.length, 2);
  assert.doesNotMatch(controller, /setUserPosition/);
});

test("web: the shared position is derived from the shared rounding", () => {
  const state = read("webapp/src/features/map/controller/useMapState.ts");
  assert.match(
    state,
    /import \{ shareable \} from "@shared\/features\/map\/location\/locationPosition";/,
  );
  assert.match(
    state,
    /userFix \? shareable\(userFix\.position, userFix\.exact\) : null/,
  );
});

test("web: feed, hubs, cursor and place search send only the shared position", () => {
  const feed = read("webapp/src/features/map/controller/useFeedController.ts");
  const core = read("src/features/map/feed/feedLoad.ts") + read("src/features/map/feed/feedQueryKey.ts");
  assert.match(feed, /lat: sharedPosition\[1\], lng: sharedPosition\[0\]/);
  // The anchor is the shared position, the map view the person chose to browse,
  // or the public point the map opens on. Never an unshared device position.
  assert.match(feed, /position: sharedPosition,/);
  assert.match(core, /const anchor = area\?\.center \?\? position \?\? INITIAL_CENTER;/);
  assert.match(core, /\{ lat: query\.anchor\[1\], lng: query\.anchor\[0\] \}/);
  assert.match(core, /feedPageCursor\(loaded, anchor\)/);
  assert.doesNotMatch(feed + core, /spotsRef\.current\.at\(-1\)/);
  assert.doesNotMatch(feed + core, /userPosition/);
  const search = read("webapp/src/features/map/controller/useSearchController.ts");
  assert.match(search, /searchBias: c\.sharedPosition/);
  assert.equal(
    read("src/features/map/search/usePlaceSearch.ts").match(/bias: searchBias \?\? readMapCenter\(center\)/g)?.length,
    2,
  );
  assert.doesNotMatch(search, /userPosition/);
});

test("web: only the dot, the preview layout and the state read the exact position", () => {
  const readers = walk("webapp/src")
    .filter((path) => /\.(ts|tsx)$/.test(path))
    .filter((path) => /\buserPosition\b/.test(read(path)))
    .sort();
  assert.deepEqual(readers, [
    "webapp/src/features/map/MapLayerSection.tsx",
    "webapp/src/features/map/controller/useMapState.ts",
    "webapp/src/features/map/useSpotNotes.ts",
  ]);
  assert.match(
    read("src/features/map/composer/useComposerFlow.ts"),
    /has_user_location: !!userPosition,/,
  );
  const composerFlow = read("src/features/map/composer/useComposerFlow.ts");
  assert.equal(composerFlow.match(/\buserPosition\b/g)?.length, 4);
  assert.doesNotMatch(composerFlow, /userPosition\s*\?\?|userPosition\[|center: userPosition/);
});
