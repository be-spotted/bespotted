import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { PIN_PICTURE_SIZE, pinPictureImages, pinPictureKey, pinPictureProperties } = await import(
  "../src/features/map/view/pinPictures.ts"
);
const { PIN_PICTURE_RADIUS, SPOT_PIN, SPOT_PIN_LIFE_STEPS, spotPinFrameName, spotPinLook } = await import(
  "../src/features/map/spotPin.ts"
);
const { SPOT_PIN_SCALE } = await import("../src/features/map/spotPinFeatures.ts");
const { quietBasemap } = await import("../src/features/map/quietBasemap.ts");
const { tilePlacesOf, viewTilesOf, placeInArea } = await import("../src/features/map/tilePlaces.ts");
const { markedPinId } = await import("../src/features/map/view/usePinTap.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const now = new Date(2026, 10, 6, 12, 0).getTime();
const spot = (fields = {}) => ({
  id: "a",
  latitude: 51.1,
  longitude: 17.06,
  authorName: "Marta",
  createdAt: new Date(2026, 10, 6, 6).toISOString(),
  expiresAt: new Date(2026, 10, 6, 18).toISOString(),
  isMeetup: false,
  repliesCount: 0,
  ...fields,
});
const PIN = "/uploads/media/p.pin.jpg?expires=1&signature=x";

test("only a server pin copy is drawn as a pin's picture, one image per picture", () => {
  assert.equal(pinPictureKey(PIN), "pin-picture:/uploads/media/p.pin.jpg");
  assert.equal(pinPictureKey("/uploads/media/p.pin.jpg?expires=2&signature=y"), pinPictureKey(PIN));
  assert.equal(pinPictureKey("/uploads/media/p.small.jpg?expires=1"), null);
  assert.equal(pinPictureKey("https://img.clerk.com/avatar"), null);
  assert.equal(pinPictureKey(null), null);
  const images = pinPictureImages(
    [spot({ pinPictureUrl: PIN }), spot({ id: "b", pinPictureUrl: PIN }), spot({ id: "c" })],
    (url) => `https://api.example${url}`,
  );
  assert.deepEqual(Object.keys(images), ["pin-picture:/uploads/media/p.pin.jpg"]);
});

test("a picture sits on the face under its frame; a meetup today keeps its hour", () => {
  const look = spotPinLook(spot({ pinPictureUrl: PIN }), now);
  const properties = pinPictureProperties(spot({ pinPictureUrl: PIN }), look, [0, 0]);
  assert.equal(properties.pinFrame, spotPinFrameName("post", look.life));
  const [x, y] = properties.pinPictureOffset;
  assert.equal(x, 0);
  assert.ok(Math.abs(y * PIN_PICTURE_SIZE + SPOT_PIN.MIDDLE * SPOT_PIN_SCALE) < 1e-9);
  assert.ok(Math.abs(PIN_PICTURE_SIZE * 96 - 2 * PIN_PICTURE_RADIUS * SPOT_PIN_SCALE) < 1e-9);
  assert.ok(PIN_PICTURE_RADIUS * Math.SQRT2 <= SPOT_PIN.DISK, "the square's corners stay on the disk");
  const today = spot({ isMeetup: true, meetupAt: new Date(2026, 10, 6, 18).toISOString(), pinPictureUrl: PIN });
  assert.deepEqual(pinPictureProperties(today, spotPinLook(today, now), [0, 0]), {});
});

test("every frame a picture pin asks for is a generated file", () => {
  const sprites = read("src/features/map/view/spotPinSprites.ts");
  for (const kind of ["post", "meetup"]) {
    for (const life of SPOT_PIN_LIFE_STEPS) {
      const name = spotPinFrameName(kind, life);
      assert.ok(sprites.includes(`"${name}"`), `${name} is not listed`);
      assert.ok(existsSync(new URL(`../assets/map-pins/${name}@3x.png`, import.meta.url)), `${name} has no file`);
    }
  }
});

test("the app's quiet base map names no city before the areas level", () => {
  const style = {
    layers: [
      { id: "place_city", type: "symbol", "source-layer": "place", paint: {} },
      { id: "place_country_major", type: "symbol", "source-layer": "place", layout: {} },
      { id: "meetup_poi_dot", type: "circle" },
    ],
  };
  const app = quietBasemap(style, { cityNamesBeforeAreas: false });
  assert.equal(app.layers.length, 2);
  assert.equal(app.layers[0].minzoom, 10);
  assert.equal(quietBasemap(style).layers[0].minzoom, undefined);
  assert.equal(app.layers[1].layout.visibility, "none");
  assert.equal(quietBasemap(style).layers[0].paint["text-opacity"][2][2], 0.35);
});

test("base map places come from the tile features, keyed by name, class and place", () => {
  const feature = (name, longitude, latitude, extra = {}) => ({
    geometry: { type: "Point", coordinates: [longitude, latitude] },
    properties: { name, class: "cafe", ...extra },
  });
  const places = tilePlacesOf(
    [feature("Kawiarnia", 17.06, 51.1), feature("Kawiarnia", 17.06, 51.1), feature("Park", 17.07, 51.11, { class: "park", "name:pl": "Park Szczytnicki" })],
    "pl",
  );
  assert.equal(places.length, 2);
  assert.equal(places[1].name, "Park Szczytnicki");
  assert.equal(places[1].green, true);
  const { keys, area } = viewTilesOf({ west: 17.0, south: 51.08, east: 17.08, north: 51.12 });
  assert.ok(keys.length > 1);
  assert.ok(places.every((place) => placeInArea(place, area)));
});

test("the grown pin is the open post's, else the card in view in the map state", () => {
  assert.equal(markedPinId("card", "peek"), "card");
  assert.equal(markedPinId(null, "peek"), null);
  assert.equal(markedPinId("card", "full"), null);
});

test("the map, the card row, Show on map, locate and the composer are wired", () => {
  const layer = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(layer, /<Images images=\{pictures\} \/>/);
  assert.match(layer, /openSpot: pressPin/);
  assert.match(layer, /\{hasPlaceTiles \? <TilePlaceProbe \/> : null\}/);
  const layers = read("src/features/map/view/SpotMarkerLayers.tsx");
  assert.ok(layers.indexOf('pinLayerId("picture", depthIndex)') > layers.indexOf('pinLayerId("body", depthIndex)'));
  assert.ok(layers.indexOf('pinLayerId("frame", depthIndex)') > layers.indexOf('pinLayerId("picture", depthIndex)'));
  assert.doesNotMatch(read("src/features/map/view/SpotLandingMarker.tsx"), /open-spot-card|onCardLayout/);
  const screen = read("src/features/map/MapScreen.tsx");
  assert.match(screen, /useMapLocation\(\{ camera: locateCamera,/);
  assert.match(screen, /useMapCountry\(\{ api: session\.api, camera,/);
  assert.match(screen, /useResolvedMapStyle\(selectedMapProvider, showMapUnavailable,/);
  assert.match(screen, /provider\.id === preferences\.mapProviderId/);
  assert.match(read("src/features/map/view/FeedSection.tsx"), /mapCameraApi\(camera\)\.focusSpot\(spot,/);
  const show = read("src/features/map/postDetail/useShowSpotOnMap.ts");
  assert.match(show, /requestFeedCard\?\.\(spot\.id\)/);
  assert.match(show, /if \(plan\.followMap\) mapView\.followNextMove\(\);/);
  assert.match(read("src/features/map/spotDetail/useMapPress.ts"), /centerAboveSheet\(next, zoom, sheet\)/);
  assert.match(read("src/features/map/useResolvedMapStyle.ts"), /quietBasemap\(tuneMapStyle\(/);
});
