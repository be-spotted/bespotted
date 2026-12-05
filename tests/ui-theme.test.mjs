import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { themeNameFor, withAlpha } = await import(new URL("../src/ui/theme/themeName.ts", import.meta.url).href);

test("the theme preference picks a token theme; system follows the phone", () => {
  assert.equal(themeNameFor("oled", false), "oled");
  assert.equal(themeNameFor("light", true), "light");
  assert.equal(themeNameFor("dark", false), "dark");
  assert.equal(themeNameFor("system", true), "dark");
  assert.equal(themeNameFor("system", false), "light");
});

test("the native default theme is the app's first-run theme, OLED", () => {
  const constants = readFileSync(new URL("../src/lib/configConstants.ts", import.meta.url), "utf8");
  assert.match(constants, /DEFAULT_THEME_MODE = "oled"/);
  const provider = readFileSync(new URL("../src/ui/theme/UiTheme.tsx", import.meta.url), "utf8");
  assert.match(provider, /DEFAULT_THEME_MODE/);
});

test("withAlpha layers a hex colour and leaves other colours alone", () => {
  assert.equal(withAlpha("#ffffff", 0.08), "rgba(255, 255, 255, 0.08)");
  assert.equal(withAlpha("#4A18AE", 1), "rgba(74, 24, 174, 1)");
  assert.equal(withAlpha("transparent", 0.5), "transparent");
});
