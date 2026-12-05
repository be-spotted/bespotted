import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const { addBarItems, addSystemBarsAppearance } = require("../plugins/withAndroidActivity.js");
const { keepStatusBarMargin } = require("../plugins/withKeyboardControllerInsets.js");

const MAIN_ACTIVITY = `import android.os.Build

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    SplashScreenManager.registerOnActivity(this)
    super.onCreate(null)
  }

  override fun getMainComponentName(): String = "main"
}
`;

// H08: React Native keeps React's own text nodes at their old size after a
// live font size change, so the activity restarts for it.
test("a system font size change restarts the activity", () => {
  assert.doesNotMatch(read("plugins/withAndroidActivity.js"), /configChanges|fontScale/);
});

// H06: the bar icons follow the night mode the app put into the resources.
test("MainActivity sets both bars' icons on create, on a configuration change and on focus", () => {
  const patched = addSystemBarsAppearance(MAIN_ACTIVITY);
  assert.match(patched, /super\.onCreate\(null\)\n\s+applySystemBarsAppearance\(\)/);
  assert.match(patched, /super\.onConfigurationChanged\(newConfig\)\s+applySystemBarsAppearance\(\)/);
  assert.match(patched, /if \(hasFocus\) applySystemBarsAppearance\(\)/);
  assert.match(patched, /val night = \(resources\.configuration\.uiMode and/);
  assert.doesNotMatch(patched, /newConfig\.uiMode/);
  assert.match(patched, /bars\.isAppearanceLightStatusBars = !night\s+bars\.isAppearanceLightNavigationBars = !night/);
  assert.match(patched, /VERSION_CODES\.S\)[\s\S]*window\.insetsController\?\.setSystemBarsAppearance\(if \(night\) 0 else light, light\)/);
  assert.equal(addSystemBarsAppearance(patched), patched);
  assert.match(patched, /\}\n$/);
});

test("the theme says the same as the night mode when the splash screen ends", () => {
  const styles = () => ({ resources: { style: [{ $: { name: "AppTheme" }, item: [{ $: { name: "colorPrimary" }, _: "@color/colorPrimary" }] }] } });
  const once = addBarItems(styles());
  assert.deepEqual(
    once.resources.style[0].item.map((item) => [item.$.name, item._]),
    [
      ["colorPrimary", "@color/colorPrimary"],
      ["android:windowLightStatusBar", "?attr/isLightTheme"],
      ["android:windowLightNavigationBar", "?attr/isLightTheme"],
    ],
  );
  assert.deepEqual(addBarItems(once), once);
  assert.throws(() => addBarItems({ resources: { style: [] } }), /AppTheme not found/);
});

// H13: a window that hides the status bar (MIUI's share chooser) moves nothing.
test("the app's margin under the status bar does not depend on the bar showing", () => {
  const library = "node_modules/react-native-keyboard-controller/android/src/main/java/com/reactnativekeyboardcontroller/views/EdgeToEdgeReactViewGroup.kt";
  const patched = keepStatusBarMargin(read(library));
  assert.match(patched, /val systemBarInsets = insets\.getInsetsIgnoringVisibility\(WindowInsetsCompat\.Type\.systemBars\(\)\)/);
  assert.equal(keepStatusBarMargin(patched), patched);
  assert.throws(() => keepStatusBarMargin("class Other"), /status bar margin not found/);
  assert.match(read("app.config.ts"), /"\.\/plugins\/withKeyboardControllerInsets"/);
});

// H14: a signed picture keeps one cache entry whatever its signature.
test("an avatar is cached by its path when its address is signed", () => {
  const avatar = read("src/ui/lists/Avatar.tsx");
  assert.match(avatar, /const signed = signedMediaExpiry\(uri\) !== null;/);
  assert.match(avatar, /source=\{signed \? cachedMediaSource\(uri\) : \{ uri \}\}/);
  assert.match(avatar, /recyclingKey=\{signed \? stableMediaCacheKey\(uri\) : uri\}/);
});

test("the link in the list's last line is underlined, as every web text link", () => {
  assert.match(read("src/features/map/view/FeedListStates.tsx"), /color: colors\.accent, textDecorationLine: "underline"/);
});

test("the app config runs the activity plugin", () => {
  assert.match(read("app.config.ts"), /"\.\/plugins\/withAndroidActivity"/);
});

test("the night mode follows the app's theme, or the system's when the app follows it", async () => {
  const source = read("src/app/SystemNavigationBar.tsx");
  const fn = source.match(/export const androidColorScheme = \(themeMode: AppThemeMode, dark: boolean\) =>\s*([^;]+);/)[1];
  const androidColorScheme = new Function("themeMode", "dark", `return ${fn};`);
  assert.equal(androidColorScheme("system", true), "unspecified");
  assert.equal(androidColorScheme("system", false), "unspecified");
  assert.equal(androidColorScheme("light", false), "light");
  assert.equal(androidColorScheme("dark", true), "dark");
  assert.equal(androidColorScheme("oled", true), "dark");
  assert.match(source, /Appearance\.setColorScheme\(scheme\)/);
  assert.match(source, /SystemUI\.setBackgroundColorAsync\(colors\.canvas\)/);
  assert.match(read("src/app/theme.tsx"), /<SystemNavigationBar themeMode=\{themeMode\} \/>/);
});

// Web PR 714: the guest's sign-in item has a person icon, not the Google mark.
test("the guest's sign-in row in the account menu shows Google's mark in the icon slot, as on the web", () => {
  const row = read("src/features/map/view/AccountMenu.tsx");
  assert.match(row, /<Image source=\{GOOGLE_G_LOGO\} style=\{\{ width: GOOGLE_MARK, height: GOOGLE_MARK \}\}/);
  assert.doesNotMatch(row, /SIGN_IN_DISC/);
});

test("the top bar and the account menu draw the own avatar from its small copy", () => {
  assert.match(read("src/features/map/view/ShellTopBar.tsx"), /mediaUrlFor\(ctx\.profileAvatarSmallUrl \|\| ctx\.effectiveUserAvatar\)/);
});
