import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  mapNoteText,
  mapSpotTitle,
} from "../src/features/map/mapPresentation.ts";

const spot = (id, distanceKm) => ({ id, distanceKm });

test("map titles normalize whitespace and stay compact", () => {
  assert.equal(mapSpotTitle("  Kawa   przy parku  "), "Kawa przy parku");
  assert.equal(
    mapSpotTitle("Bardzo długi opis lokalnego wydarzenia, który nie mieści się na mapie"),
    "Bardzo długi opis lokalnego wydarzenia, który…",
  );
});

test("a note shows only a post of a few words, never a cut one", () => {
  assert.equal(mapNoteText("  Kawa   przy parku  "), "Kawa przy parku");
  assert.equal(mapNoteText("Nothing"), "Nothing");
  assert.equal(mapNoteText("Ktoś idzie dziś na kawę?"), null);
  assert.equal(mapNoteText("Najbardziejzwariowanywpisnamapie"), null);
  assert.equal(mapNoteText("   "), null);
});

test("map settings show the map style as two map thumbs, as on the web", () => {
  const settings = readFileSync(
    new URL("../src/features/map/view/SettingsPreferences.tsx", import.meta.url),
    "utf8",
  );
  const swatches = readFileSync(
    new URL("../src/features/map/settings/SettingsSwatches.tsx", import.meta.url),
    "utf8",
  );

  assert.match(settings, /t\.mapStyleLightShort/);
  assert.match(settings, /t\.mapStyleDarkShort/);
  assert.match(settings, /<SettingsSwatches<MapProviderId>/);
  assert.match(settings, /look: MAP_SWATCHES\.light, thumb: true/);
  assert.doesNotMatch(settings, /provider\.name|<Segmented/);
  assert.match(swatches, /accessibilityRole="radiogroup"/);
  assert.match(swatches, /accessibilityRole="radio"/);
});
