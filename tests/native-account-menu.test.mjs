import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { accountButtonLabel, accountMenuRows } = await import("../src/features/map/shell/accountMenuRows.ts");

const member = { language: "pl", guest: false, name: "Ola", unreadNotifications: 3, messages: { title: "Wiadomości", count: 2 }, feedback: true, signOut: true };

test("a member's menu has the web's rows in the web's order and groups, each with its own count", () => {
  assert.deepEqual(
    accountMenuRows(member).map((row) => [row.key, row.title, row.count, row.divided]),
    [
      ["profile", "Ola", 0, false],
      ["notifications", "Powiadomienia", 3, true],
      ["messages", "Wiadomości", 2, false],
      ["saved", "Zapisane", 0, false],
      ["settings", "Ustawienia", 0, false],
      ["feedback", "Opinia", 0, true],
      ["sign-out", "Wyloguj się", 0, true],
    ],
  );
  assert.equal(accountMenuRows(member)[0].subtitle, "Twój profil");
});

test("messages, feedback and sign-out leave the menu while they are off", () => {
  const keys = accountMenuRows({ ...member, messages: null, feedback: false, signOut: false }).map((row) => row.key);
  assert.deepEqual(keys, ["profile", "notifications", "saved", "settings"]);
});

test("a guest's menu is the sign-in prompt, then settings and feedback, each apart", () => {
  const rows = accountMenuRows({ ...member, guest: true, language: "en" });
  assert.deepEqual(rows.map((row) => [row.key, row.divided]), [["sign-in", false], ["settings", true], ["feedback", true]]);
  assert.equal(rows[0].title, "Sign in");
  assert.equal(rows[0].subtitle, "Use your Google account.");
});

test("the account button names the unread count it carries", () => {
  assert.equal(accountButtonLabel(member), "Konto (Powiadomienia, Wiadomości 5)");
  assert.equal(accountButtonLabel({ ...member, unreadNotifications: 0, messages: null }), "Konto");
  assert.equal(accountButtonLabel({ ...member, guest: true }), "Konto i ustawienia");
});

test("the menu hangs on the avatar, a picked row closes it before its view opens, and it leaves with the avatar", () => {
  const shell = readFileSync(new URL("../src/features/map/view/ShellTopBar.tsx", import.meta.url), "utf8");
  assert.match(shell, /<AccountMenu\s+anchor=\{avatarRef\}/);
  assert.match(shell, /accountRef=\{avatarRef\}/);
  assert.match(shell, /onClose=\{closeAccountMenu\}/);
  assert.match(shell, /if \(!avatarShown && accountMenuOpen\) accountMenu\.set\(false\);/);
  // Opening the menu renders only the top bar; the menu takes Back itself.
  assert.match(shell, /const accountMenuOpen = useStoreValue\(accountMenu\);/);
  const accountMenu = readFileSync(new URL("../src/features/map/view/AccountMenu.tsx", import.meta.url), "utf8");
  assert.match(accountMenu, /BackHandler\.addEventListener\("hardwareBackPress", \(\) => \{\s+onClose\(\);\s+return true;/);
  assert.match(shell, /"sign-in": \(\) => ctx\.onRequireAuth\?\.\("account_menu"\)/);
  // The shared Menu closes first and then runs the row, so a view the row
  // opens is one Back step over the map.
  const menu = readFileSync(new URL("../src/ui/overlays/Menu.tsx", import.meta.url), "utf8");
  const rows = readFileSync(new URL("../src/ui/overlays/MenuRows.tsx", import.meta.url), "utf8");
  assert.match(rows, /onPicked\(\);\s+item\.onPress\(\);/);
  assert.match(menu, /markRoundViewOrigin\(anchor\);\s+onClose\(\);/);
  assert.match(menu, /const grow = usePopGrow\(placed\);/);
  assert.match(rows, /accessibilityLabel=\{count > 0 \? `\$\{item\.label\} \(\$\{count\}\)` : undefined\}/);
});

test("closing a topic list returns to the feed it replaced", () => {
  const navigation = readFileSync(new URL("../src/features/map/feed/useFeedNavigation.ts", import.meta.url), "utf8");
  assert.match(navigation, /feedBefore\.current = feedBeforeTopic\(current\.current, feedBefore\.current\);/);
  assert.match(navigation, /openHub\(back\.hubId, "topic_close"\);\s+setFeedFollowingOnly\(back\.followingOnly\);/);
});
