import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { collapseSamePlaces, photonFeatureToSuggestion } = await import(
  "../src/features/search/photonSuggestion.ts"
);

const feature = (properties) => ({
  geometry: { coordinates: [17.06, 51.1] },
  properties: { countrycode: "PL", country: "Polska", ...properties },
});

test("a named place is titled by its name and keeps the street in the subtitle", () => {
  const place = photonFeatureToSuggestion(
    feature({
      name: "Politechnika Wrocławska",
      street: "wybrzeże Stanisława Wyspiańskiego",
      housenumber: "27",
      osm_key: "amenity",
      osm_value: "university",
      type: "house",
      city: "Wrocław",
    }),
    0,
  );
  assert.equal(place.title, "Politechnika Wrocławska");
  assert.match(place.subtitle, /^wybrzeże Stanisława Wyspiańskiego 27 · Wrocław/);
});

test("a street stays titled by the street", () => {
  const street = photonFeatureToSuggestion(
    feature({ name: "Łukasiewicza", osm_key: "highway", type: "street", city: "Wrocław" }),
    0,
  );
  assert.equal(street.title, "Łukasiewicza");
  assert.match(street.subtitle, /^Wrocław/);
});

test("an address without a name is titled by its street and number", () => {
  const address = photonFeatureToSuggestion(
    feature({ street: "Grunwaldzka", housenumber: "5", type: "house", city: "Wrocław" }),
    0,
  );
  assert.equal(address.title, "Grunwaldzka 5");
});

const rynek = (osmId, coordinates, extra = {}) =>
  photonFeatureToSuggestion(
    {
      geometry: { coordinates },
      properties: {
        countrycode: "PL",
        country: "Polska",
        state: "województwo dolnośląskie",
        name: "Rynek",
        osm_type: "W",
        osm_id: osmId,
        osm_key: "highway",
        type: "street",
        locality: "Dzielnica Czterech Wyznań",
        district: "Stare Miasto",
        city: "Wrocław",
        ...extra,
      },
    },
    0,
  );

test("the subtitle names the part of town and the town, without postcode or country", () => {
  const side = rynek(1, [17.0307, 51.11], { postcode: "50-106" });
  assert.equal(side.subtitle, "Stare Miasto · Wrocław");
});

test("one place split into several map objects shows once; a stop further away stays", () => {
  const list = collapseSamePlaces([
    rynek(1, [17.0318, 51.11], { osm_key: "place", type: "locality" }),
    rynek(2, [17.0307, 51.11], { postcode: "50-106" }),
    rynek(3, [17.033, 51.1094], { postcode: "50-102" }),
    rynek(4, [17.0267, 51.1098], { osm_key: "railway", type: "house", street: "Kazimierza Wielkiego" }),
    rynek(5, [17.0265, 51.1094], { osm_key: "highway", type: "house", street: "Kazimierza Wielkiego" }),
    rynek(6, [19.94, 50.06], { district: "Stare Miasto", city: "Kraków" }),
  ]);
  assert.deepEqual(
    list.map((item) => item.subtitle),
    ["Stare Miasto · Wrocław", "Kazimierza Wielkiego · Stare Miasto · Wrocław", "Stare Miasto · Kraków"],
  );
});

test("in English one place under its English and Polish names shows once", () => {
  const list = collapseSamePlaces([
    rynek(1, [17.0306757, 51.110049], { type: "street" }),
    rynek(2, [17.0318427, 51.1100431], { name: "The Market Square", osm_key: "place", type: "locality" }),
    rynek(3, [17.0264831, 51.1094491], { osm_key: "highway", type: "house", street: "Kazimierza Wielkiego" }),
    rynek(4, [17.0266728, 51.1097822], {
      name: "The Market Square",
      osm_key: "railway",
      type: "house",
      street: "Kazimierza Wielkiego",
    }),
  ]);
  assert.deepEqual(
    list.map((item) => `${item.title} | ${item.subtitle}`),
    ["Rynek | Stare Miasto · Wrocław", "Rynek | Kazimierza Wielkiego · Stare Miasto · Wrocław"],
  );
});

test("two different places of one class at one address both stay", () => {
  const shop = (osmId, name) =>
    photonFeatureToSuggestion(
      feature({ name, osm_id: osmId, osm_type: "N", osm_key: "shop", street: "Rynek", housenumber: "5", city: "Wrocław" }),
      0,
    );
  assert.equal(collapseSamePlaces([shop(1, "Pizza Hut"), shop(2, "Pizzeria Roma")]).length, 2);
});
