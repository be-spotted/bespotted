import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { languageForLocale } = await import("../src/i18n/languageForLocale.ts");
const { COPY } = await import("../src/i18n/copy.ts");

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the default language is Polish only for Polish devices", () => {
  assert.equal(languageForLocale("pl"), "pl");
  assert.equal(languageForLocale("PL"), "pl");
  assert.equal(languageForLocale("en"), "en");
  assert.equal(languageForLocale("de"), "en");
  assert.equal(languageForLocale(null), "en");
  assert.equal(languageForLocale(undefined), "en");
});

test("login and block copy exists in both languages", () => {
  for (const language of ["pl", "en"]) {
    for (const key of [
      "loginIntro",
      "loginWithGoogle",
      "loginClose",
      "loginBack",
      "loginSkipLabel",
      "loginSkip",
      "loginAgeNotice",
      "loginGoogleUnavailable",
      "loginGoogleFailed",
      "loginAppleFailed",
      "blockConfirmTitle",
      "blockConfirmBody",
      "reportReasonOther",
    ]) {
      assert.notEqual(COPY[language][key]?.trim(), "", `${language}.${key}`);
    }
  }
});

test("no Alert.alert call can lose buttons on Android (limit is 3)", () => {
  const account = source("src/features/map/account/useAccountActions.ts");

  assert.match(account, /openChoice\(\{/);
  assert.equal(account.match(/options: reasons\.map/g)?.length, 1);
});

test("report reasons open as the one AlertHost dialog, not a separate sheet", () => {
  const screen = source("src/features/map/MapScreen.tsx");
  const choice = source("src/features/moderation/reportReasonChoice.ts");

  assert.match(screen, /openChoice: reportReasonChoice\(t\.cancel\)/);
  assert.match(choice, /Alert\.alert\(title, undefined, \[/);
  assert.match(choice, /style: "cancel" as const/);
});

test("profile image upload errors are shown inside the editor", () => {
  const actions = source("src/features/map/profile/useProfileActions.ts");
  const editor = source("src/features/profile/EditProfileSheet.tsx");
  const upload = actions.slice(actions.indexOf("const chooseProfileImage"));

  assert.doesNotMatch(
    upload.slice(0, upload.indexOf("const openOwnProfile")).split("} catch")[1],
    /setSnack/,
  );
  assert.match(editor, /setSaveError\(error \?\? ""\)/);
  assert.match(editor, /run\("avatar", ctx\.chooseProfileAvatar\)/);
  assert.match(editor, /run\("cover", ctx\.chooseProfileCover\)/);
});
