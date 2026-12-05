import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const webSrc = path.join(path.dirname(fileURLToPath(import.meta.url)), "../webapp/src");
const read = (file) => readFileSync(path.join(webSrc, file), "utf8");

test("the first settings screen has no accent-filled segmented controls", () => {
  const preferences = read("features/settings/SettingsPreferences.tsx");
  assert.doesNotMatch(preferences, /Segmented/);
  // Language: the value and the shared menu with a check on the current one.
  assert.match(preferences, /checked: ctx\.language === id/);
  assert.match(preferences, /<Menu anchor=\{menu\.anchorRef\}/);
  // Theme and map: choices that show themselves, named for a screen reader.
  assert.match(preferences, /role="radiogroup"/);
  assert.match(preferences, /aria-label=\{option\.label\}/);
  const css = read("styles/settings.css");
  const selected = css.slice(css.indexOf('.settings-swatch[aria-checked="true"]'));
  assert.match(selected.slice(0, selected.indexOf("}")), /var\(--bs-text-primary\)/);
  assert.doesNotMatch(css.slice(css.indexOf(".settings-value"), css.indexOf(".segmented {")), /--bs-accent/);
});

test("a menu row can be one of a set of choices", () => {
  const menu = read("ui/Menu.tsx");
  assert.match(menu, /"menuitemradio"/);
  assert.match(menu, /aria-checked=\{item\.checked\}/);
  // Arrow keys and the first focus reach both kinds of row.
  assert.doesNotMatch(menu, /\[role='menuitem'\]/);
});

test("Settings has no account row, and first-screen rows carry no helper text", () => {
  const rows = read("features/settings/SettingsRows.tsx");
  const sheet = read("features/settings/SettingsSheet.tsx");
  // Profile and sign-in are the first row of the account menu and the rail's
  // last item; Settings does not repeat them.
  assert.doesNotMatch(rows + sheet, /SettingsAccountRow|startSignIn|openOwnProfile|settings-account/);
  assert.doesNotMatch(rows, /copy\.description/);
  assert.doesNotMatch(sheet, /description=/);
  assert.match(sheet, /SHELL_COPY\[ctx\.language\]\.feedbackShort/);
});
