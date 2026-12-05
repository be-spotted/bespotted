import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const { LOCATION_COPY } = await import("../src/features/map/location/locationCopy.ts");
const { MAP_CONTROL_LOCALE } = await import("../src/i18n/mapControlLocale.ts");

test("the search X empties the field and keeps search open", () => {
  const section = read("webapp/src/features/map/SearchSection.tsx");
  const clearText = section.match(/const clearText = \(\) => \{([\s\S]*?)\n  \};/)?.[1] ?? "";
  assert.match(clearText, /change\(""\)/);
  assert.match(clearText, /inputRef\.current\?\.focus\(\)/);
  assert.doesNotMatch(clearText, /clearSearch/);
  assert.match(section, /label=\{t\.clearSearch\} onClick=\{clearText\}/);
  assert.match(section, /icon=\{mdiArrowLeft\}[^\n]*onClick=\{closeSearch\}/);
});

test("a long toast wraps inside the screen and stays longer", () => {
  const toast = read("webapp/src/ui/Toast.tsx");
  assert.match(toast, /setTimeout\(\(\) => onDone\(current\.id\), toastShowMs\(current\.text\)\)/);
  assert.match(toast, /LONG_SHOW_MS = 8_000/);
  const css = read("webapp/src/styles/layout.css");
  const toastRule = css.match(/\n\.toast \{([^}]*)\}/)?.[1] ?? "";
  assert.match(toastRule, /min-width: 0;/);
  const textRule = css.match(/\.toast-text \{([^}]*)\}/)?.[1] ?? "";
  assert.doesNotMatch(textRule, /nowrap|ellipsis/);
});

test("blocked location says where to allow it, in both languages", () => {
  assert.match(LOCATION_COPY.pl.locationBlockedInBrowser, /ustawieniach strony w przeglądarce/);
  assert.match(LOCATION_COPY.en.locationBlockedInBrowser, /browser's site settings/);
  const controller = read("webapp/src/features/map/controller/useLocationController.ts");
  assert.match(controller, /denied \? "locationBlockedInBrowser"/);
});

test("map control names follow a language switch without a reload", () => {
  const labels = read("webapp/src/features/map/mapControlLabels.ts");
  for (const key of ["NavigationControl.ResetBearing", "AttributionControl.ToggleAttribution"]) {
    assert.ok(labels.includes(`"${key}"`), key);
    assert.ok(MAP_CONTROL_LOCALE.pl[key] && MAP_CONTROL_LOCALE.en[key], key);
  }
  const section = read("webapp/src/features/map/MapLayerSection.tsx");
  assert.match(section, /labelMapControls\(mapInstance\.getContainer\(\), ctx\.language\);\s*\}, \[mapInstance, ctx\.language\]\)/);
});

test("the legal links under a dialog get the full target height on touch", () => {
  const css = read("webapp/src/styles/targets.css");
  assert.match(css, /@media \(pointer: coarse\) \{[\s\S]*\.dialog-legal a::after \{[\s\S]*var\(--bs-target-min\)/);
});
