import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) =>
  readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("OLED is a persisted theme option with a true-black base", async () => {
  const [types, root, screen, settings, theme] = await Promise.all([
    source("src/app/types.ts"),
    source("src/app/AppRoot.tsx"),
    source("src/features/map/MapScreen.tsx"),
    source("src/features/map/view/SettingsPreferences.tsx"),
    source("src/app/theme.tsx"),
  ]);

  assert.match(types, /"system" \| "light" \| "dark" \| "oled"/);
  assert.match(root, /parsed\.themeMode === "oled"/);
  assert.match(settings, /system: "system",\s*light: "light",\s*dark: "dark",\s*oled: "oledShort"/);
  assert.match(screen, /const \{ themeMode, setThemeMode \} = React\.useContext\(ThemeModeContext\)/);
  assert.doesNotMatch(screen, /useState<AppThemeMode>/);
  assert.match(theme, /<UiThemeProvider themeMode=\{themeMode\}>/);
});

test("one theme reaches every layer and the status bar, with no second theme", async () => {
  const [theme, tokens, root, portal] = await Promise.all([
    source("src/app/theme.tsx"),
    source("src/ui/tokens/webTokens.ts"),
    source("src/app/AppRoot.tsx"),
    source("src/features/map/view/PortalHost.tsx"),
  ]);

  assert.match(tokens, /oled: \{\n\s+canvas: "#000000"/);
  assert.match(theme, /<UiThemeProvider themeMode=\{themeMode\}>/);
  assert.doesNotMatch(theme + portal, /react-native-paper|PaperProvider|<Portal/);
  assert.match(theme, /<SystemBars \/>/);
  assert.doesNotMatch(root, /expo-status-bar|<StatusBar/);
  assert.doesNotMatch(portal, /StatusBar|useTheme/);
});

test("the map follows the selected theme and has an OLED offline state", async () => {
  const [controller, layer, fallback] = await Promise.all([
    source("src/features/map/settings/useMapPreferences.ts"),
    source("src/features/map/view/MapLayerSection.tsx"),
    source("src/features/map/mapStyleFallback.ts"),
  ]);

  assert.match(controller, /mapProviderIdForTheme\(nextThemeMode, dark\)/);
  assert.match(layer, /mapTintColorForTheme\(themeMode, ctx\.dark\)/);
  assert.match(fallback, /tone === "oled"[\s\S]*"#000000"/);
});

test("composer metadata stays outside overlapping layers and the map has no feedback button", async () => {
  const [captionField, mapView, searchView] = await Promise.all([
    source("src/features/spots/ComposerCaptionField.tsx"),
    source("src/features/map/view/MapScreenView.tsx"),
    source("src/features/map/view/SearchSection.tsx"),
  ]);
  // The error and counter line sits under the field and always keeps its height.
  assert.match(captionField, /marginTop: space\[1\]/);
  assert.doesNotMatch(captionField, /marginTop: -/);
  assert.match(captionField, /\{error \?\? " "\}/);
  assert.doesNotMatch(mapView, /FeedbackMapButton/);
  assert.doesNotMatch(searchView, /feedbackMapButtonSlot/);
  assert.doesNotMatch(searchView, /openFeedback/);
});

test("compass is placed below the top search menu outside header overlay", async () => {
  const layer = await source("src/features/map/view/MapLayerSection.tsx");
  const chrome = await source("src/features/map/view/useMapChrome.ts");

  assert.match(layer, /const covered = fullScreenOpen \|\| searchFullscreenOpen;/);
  assert.match(layer, /compass=\{false\}/);
  assert.match(layer, /\{covered \? null : \(\s+<MapCompass [^>]*place=\{compass\} topInset=\{topUiInset \?\? 0\} onPress=\{resetNorth\} \/>/);
  assert.match(chrome, /compassPlace\(mapHeight \|\| Number\.POSITIVE_INFINITY, MAP_TOP_BAR_HEIGHT\)/);
});

test("profile stats have no stray text outside a Text component", async () => {
  const sheet = await source("src/features/map/view/ProfileSheet.tsx");
  assert.doesNotMatch(sheet, /\)\}\\n/);
});
