import assert from "node:assert/strict";
import test from "node:test";

import {
  initialMapStyleState,
  nextMapStyleState,
  offlineMapStyle,
} from "../src/features/map/mapStyleFallback.ts";

const provider = {
  dark: false,
  url: "https://tiles.openfreemap.org/styles/liberty",
  fallbackUrl: "https://api.be-spotted.org/tiles/styles/liberty",
};

test("map starts from the remote style without a blank preflight", () => {
  assert.deepEqual(initialMapStyleState(provider), {
    mapStyle: provider.url,
    source: "primary",
  });
});

test("native renderer failure advances through gateway and offline fallback", () => {
  const primary = initialMapStyleState(provider);
  const fallback = nextMapStyleState(primary, provider, "light");
  const offline = nextMapStyleState(fallback, provider, "light");

  assert.deepEqual(fallback, {
    mapStyle: provider.fallbackUrl,
    source: "fallback",
  });
  assert.equal(offline.source, "offline");
  assert.deepEqual(offline.mapStyle, offlineMapStyle("light"));
});

test("OLED offline fallback keeps the map canvas truly black", () => {
  const offline = offlineMapStyle("oled");
  assert.equal(
    offline.layers[0].paint["background-color"],
    "#000000",
  );
});

test("Android map uses TextureView so profile overlays do not flash", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(
    new URL("../src/features/map/view/MapLayerSection.tsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /androidView="texture"/);
  assert.doesNotMatch(source, /androidView="surface"/);
});

test("map opens on Poland and keeps the feed below the map", async () => {
  const { readFile } = await import("node:fs/promises");
  const constants = await readFile(
    new URL("../src/lib/configConstants.ts", import.meta.url),
    "utf8",
  );
  const screen = await readFile(
    new URL("../src/features/map/feed/useFeedSheet.ts", import.meta.url),
    "utf8",
  );

  assert.match(constants, /INITIAL_CENTER[^=]*= \[17\.0617, 51\.1079\]/);
  assert.match(constants, /INITIAL_MAP_ZOOM = 13\.5/);
  assert.match(screen, /useState<FeedLevel>\("peek"\)/);
});

test("spot placement drags a compact pin without coupling it to map movement", async () => {
  const { readFile } = await import("node:fs/promises");
  const map = await readFile(
    new URL("../src/features/map/view/MapLayerSection.tsx", import.meta.url),
    "utf8",
  );
  const marker = await readFile(
    new URL("../src/features/map/view/MapPin.tsx", import.meta.url),
    "utf8",
  );
  const placement = await readFile(
    new URL("../src/features/map/view/MapPlacementMarkers.tsx", import.meta.url),
    "utf8",
  );
  const regionHandler = map.slice(
    map.indexOf("onRegionDidChange"),
    map.indexOf("onPress={pressMap}"),
  );

  assert.match(placement, /id="draft-location"[\s\S]*draggable[\s\S]*onDragEnd=/);
  assert.match(map, /setDraftCoordinateFromMap\(next\)/);
  assert.doesNotMatch(regionHandler, /setDraftCoordinate/);
  assert.match(marker, /const HEAD = 38;/);
  assert.match(marker, /backgroundColor: look\.fill/);
  assert.equal(placement.match(/<MapPin \/>/g)?.length, 2);
});

test("spot placement can move the draft pin to the current location", async () => {
  const { readFile } = await import("node:fs/promises");
  const placement = await readFile(
    new URL("../src/features/spots/ComposerPlaceRow.tsx", import.meta.url),
    "utf8",
  );
  const sheet = await readFile(
    new URL("../src/features/map/view/ComposerSheet.tsx", import.meta.url),
    "utf8",
  );
  const controller = await readFile(
    new URL("../src/features/map/location/useMapLocation.ts", import.meta.url),
    "utf8",
  );
  const copy = await readFile(
    new URL("../src/features/spots/spotComposerCopy.ts", import.meta.url),
    "utf8",
  );

  assert.match(sheet, /onLocate: \(\) => void ctx\.locate\(\)/);
  assert.match(placement, /icon="crosshairs-gps"[\s\S]*onPress=\{place\.onLocate\}/);
  assert.match(controller, /if \(moveDraft\) setDraftCoordinate\(next\)/);
  assert.match(copy, /useCurrentLocation: "Użyj mojej lokalizacji"/);
});

test("the map draws every level's pins and squares itself, without map clusters", async () => {
  const { readFile } = await import("node:fs/promises");
  const read = (path) => readFile(new URL(`../src/features/map/${path}`, import.meta.url), "utf8");
  const map = await read("view/MapLayerSection.tsx");
  const layers = await read("view/SpotMarkerLayers.tsx");

  assert.doesNotMatch(map, /cluster/);
  assert.match(map, /data=\{pinSource\.data\}/);
  assert.match(map, /onPress=\{pressSpotSource\}/);
  assert.match(map, /<SpotSource[\s\S]*level=\{levels\.level\}/);
  assert.match(await read("view/SpotSource.tsx"), /<SpotMarkerLayers \{\.\.\.layers\} \/>/);
  assert.doesNotMatch(map, /SpotHubAnnotation|SpotMapAnnotation/);
  assert.match(layers, /\["==", \["get", "level"\], level\]/);
  assert.doesNotMatch(layers, /point_count/);
});
