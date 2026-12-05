import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { handleConfirms } = await import("../src/features/map/settings/deleteConfirm.ts");
const { legalDocumentUrl } = await import("../src/features/map/legal/legalDocuments.ts");
const { mapOpenLayers } = await import("../src/features/map/navigation/mapLayers.ts");
const { openLayerKeys } = await import("../src/features/map/navigation/layerStack.ts");

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("account deletion needs the handle typed out, without minding @, case or spaces", () => {
  assert.equal(handleConfirms("@Ania_K", "@ania_k"), true);
  assert.equal(handleConfirms("  ania_k ", "@ania_k"), true);
  assert.equal(handleConfirms("", "@ania_k"), false);
  assert.equal(handleConfirms("@ania", "@ania_k"), false);
  assert.match(source("webapp/src/features/settings/DeleteAccountRow.tsx"), /handleConfirms\(typed, handle\)/);
  assert.match(source("src/features/map/settings/DeleteAccountRow.tsx"), /handleConfirms\(typed, handle\)/);
});

test("legal links open the reader's language on the web and in the app alike", () => {
  assert.equal(legalDocumentUrl("terms", "pl"), "https://be-spotted.org/terms/");
  assert.equal(legalDocumentUrl("privacy", "en"), "https://be-spotted.org/privacy/#english");
  assert.equal(legalDocumentUrl("childSafety", "en"), "https://be-spotted.org/child-safety/#english");
  assert.match(source("webapp/src/features/legal/LegalLinks.tsx"), /legalDocumentUrl\(document, language\)/);
  assert.match(source("src/features/map/legal/LegalLinks.tsx"), /legalDocumentUrl\(document, language\)/);
});

test("the privacy page is its own Back step over Settings", () => {
  const closed = {
    accountMenuOpen: false, authPromptOpen: false, chatOpen: false, composer: false, editingSpot: false,
    feedbackOpen: false, legalGateOpen: false, legalOpen: false, listOpen: false, messagesOpen: false,
    moderationOpen: false, notificationsOpen: false, placing: false, postOpen: false, profileEditorOpen: false,
    profileOpen: false, repliesOpen: false, reportOpen: false, savedSpotsOpen: false, searchExpanded: false,
    settingsOpen: false, settingsPageOpen: false, topicOpen: false,
  };
  assert.deepEqual(openLayerKeys(mapOpenLayers({ ...closed, settingsOpen: true })), ["settings"]);
  assert.deepEqual(openLayerKeys(mapOpenLayers({ ...closed, settingsOpen: true, settingsPageOpen: true })), ["settings", "settingsPage"]);
  assert.deepEqual(openLayerKeys(mapOpenLayers({ ...closed, settingsPageOpen: true })), []);
  assert.match(source("src/features/map/navigation/useMapLayerBack.ts"), /settingsPage: \(\) => c\.setSettingsPage\("main"\)/);
  assert.match(source("src/features/map/view/SettingsSheet.tsx"), /onPress: ctx\.goBack/);
});

test("settings follow the web's groups and drop the app-only operator row", () => {
  const main = source("src/features/map/view/SettingsMainPage.tsx");
  const order = [
    "<SettingsPreferences",
    "<PushSetting",
    "<OfficialPostsSetting",
    "t.privacyAndData",
    "feedbackShort",
    "donate.title",
  ].map((marker) => main.indexOf(marker));
  assert.ok(order.every((index) => index >= 0), String(order));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.match(main, /Linking\.openURL\(DONATE_URL\)/);
  // Settings starts at Preferences: no account row, no sign-in or sign-out,
  // and the first screen's rows carry no helper lines.
  assert.doesNotMatch(main, /openModeration|isAdmin|react-native-paper|SettingsAccountRow|t\.logout|description=/);
  assert.doesNotMatch(source("src/features/map/settings/OfficialPostsSetting.tsx"), /copy\.description/);
  const privacy = source("src/features/map/view/SettingsPrivacyPage.tsx");
  assert.ok(privacy.indexOf("<AnalyticsSetting") < privacy.indexOf("<FriendsListSetting"));
  assert.ok(privacy.indexOf("<MessagePolicyRow") < privacy.indexOf("t.exportData"));
  assert.ok(privacy.lastIndexOf("<DeleteAccountRow") > privacy.indexOf("t.exportData"));
});

test("ported settings, saved and legal views use only the shared primitives", () => {
  for (const path of [
    "src/features/map/settings/SettingsRows.tsx",
    "src/features/map/settings/Segmented.tsx",
    "src/features/map/settings/AnalyticsSetting.tsx",
    "src/features/map/settings/DeleteAccountRow.tsx",
    "src/features/map/settings/FriendsListSetting.tsx",
    "src/features/map/settings/MessagePolicyRow.tsx",
    "src/features/map/settings/OfficialPostsSetting.tsx",
    "src/features/map/settings/PushSetting.tsx",
    "src/features/map/view/SettingsSheet.tsx",
    "src/features/map/view/SettingsMainPage.tsx",
    "src/features/map/view/SettingsPrivacyPage.tsx",
    "src/features/map/view/SettingsPreferences.tsx",
    "src/features/map/settings/SettingsSwatches.tsx",
    "src/features/map/settings/SettingsValueMenu.tsx",
    "src/features/map/view/LegalSheet.tsx",
    "src/features/profile/SavedSpotsSheet.tsx",
    "src/features/profile/ScheduledSpotsSection.tsx",
  ]) {
    assert.doesNotMatch(source(path), /react-native-paper|MaterialCommunityIcons|#[0-9A-Fa-f]{6}\b/, path);
  }
});

test("preferences show their value: language opens a menu, theme and map are pictures", () => {
  const preferences = source("src/features/map/view/SettingsPreferences.tsx");
  assert.match(preferences, /<SettingsValueMenu<AppLanguage>/);
  assert.match(preferences, /<SettingsSwatches<AppThemeMode>/);
  assert.match(preferences, /description=\{t\[THEME_KEYS\[themeMode\]\]\}/);
  assert.doesNotMatch(preferences, /Segmented/);
  const value = source("src/features/map/settings/SettingsValueMenu.tsx");
  assert.match(value, /checked: option\.id === value/);
  assert.match(value, /name="unfold-more-horizontal" size=\{MARK\}/);
  const swatches = source("src/features/map/settings/SettingsSwatches.tsx");
  assert.match(swatches, /colors\.textPrimary/);
  assert.doesNotMatch(swatches, /colors\.accent/, "the selected one has a plain ring, never the accent");
});

test("the theme dots and map thumbs are the web's own colours", async () => {
  const { THEME_SWATCHES, MAP_SWATCHES } = await import("../src/features/map/settings/swatchLooks.ts");
  const css = source("webapp/src/styles/settings.css").toLowerCase();
  const rule = (name) => css.slice(css.indexOf(`.settings-swatch.${name} {`), css.indexOf("}", css.indexOf(`.settings-swatch.${name} {`)));
  assert.match(rule("theme-system"), new RegExp(`linear-gradient\\(135deg, ${THEME_SWATCHES.system.backgroundColor} 50%, #000000 50%\\)`));
  assert.ok(rule("theme-light").includes(THEME_SWATCHES.light.backgroundColor));
  assert.ok(rule("theme-dark").includes(THEME_SWATCHES.dark.backgroundColor));
  assert.ok(rule("theme-oled").includes(THEME_SWATCHES.oled.backgroundColor));
  for (const [name, look] of [["map-light", MAP_SWATCHES.light], ["map-dark", MAP_SWATCHES.dark]]) {
    const web = rule(name).replace(/\s+/g, " ");
    assert.ok(web.includes(look.backgroundColor), name);
    for (const gradient of look.backgroundImage.split(/, (?=linear-gradient)/)) assert.ok(web.includes(gradient), `${name}: ${gradient}`);
  }
});

test("a menu and the feedback note grow on the web's menu spring, and only appear with reduced motion", () => {
  const grow = source("src/ui/motion/usePopGrow.ts");
  assert.match(grow, /withSpring\(1, menuMotion\.spring, /);
  assert.match(grow, /withTiming\(1, \{ duration: menuMotion\.fadeMs, easing: Easing\.linear \}\)/);
  assert.match(grow, /if \(reduced\) \{\s+scale\.value = 1;\s+opacity\.value = 1;/);
  assert.match(source("src/features/moderation/FeedbackNote.tsx"), /const grow = usePopGrow\(true\);/);
});
