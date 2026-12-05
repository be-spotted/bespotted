import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("beta feedback is reachable from the account menu, auth-gated and private", () => {
  const menu = read("../src/features/map/shell/accountMenuRows.ts");
  const shell = read("../src/features/map/view/ShellTopBar.tsx");
  const settings = read("../src/features/map/view/SettingsMainPage.tsx");
  const note = read("../src/features/moderation/FeedbackNote.tsx");
  const portal = read("../src/features/map/view/PortalHost.tsx");
  const screen = read("../src/features/map/MapScreen.tsx");
  const feedbackHook = read("../src/features/moderation/useFeedbackForm.ts");

  assert.match(menu, /row\("feedback", shell\.feedbackShort, \{ divided: true \}\)/);
  assert.match(shell, /feedback: \(\) => ctx\.openFeedback\("account_menu"\)/);
  assert.match(shell, /feedback: ctx\.feedbackAvailable && !ctx\.demo/);
  assert.match(settings, /!ctx\.demo && ctx\.feedbackAvailable/);
  assert.match(settings, /ctx\.openFeedback\(\)/);
  assert.doesNotMatch(settings, /openModeration|isAdmin/);
  assert.match(note, /copy\.feedbackRateLimited/);
  assert.match(shell, /<FeedbackNote ctx=\{ctx\} \/>/);
  assert.doesNotMatch(portal, /ModerationInbox|FeedbackSheet/);
  assert.match(screen, /useFeedbackForm\(withExtras<FeedbackFormInput>\(ctx, \{ thanks: showFeedbackThanks \}\)\)/);
  assert.match(feedbackHook, /input\.requireAuth\("beta_feedback"\)/);
  assert.match(feedbackHook, /type FeedbackSource = "map_flag" \| "account_menu"/);
  assert.match(feedbackHook, /message: trimmed/);
  assert.doesNotMatch(feedbackHook, /feedback_content/);
  assert.match(
    feedbackHook,
    /const feedbackAvailable = operationalFlags\.feedbackEnabled/,
  );
  assert.doesNotMatch(feedbackHook, /feedbackMapShortcut|feedbackExperimentEnabled/);
  assert.match(feedbackHook, /category === "idea"[\s\S]*feature_request_submitted/);
});


test("feedback is a note with nothing to choose first, as on the web", () => {
  const note = read("../src/features/moderation/FeedbackNote.tsx");

  // No kind is chosen at the start, and no choice is sent as "other".
  assert.match(note, /useState<Draft>\(\{ kind: null, message: "" \}\)/);
  assert.match(note, /ctx\.submitFeedback\(kind \?\? "other", message\)/);
  // One text: no label, example or privacy warning beside the question.
  assert.doesNotMatch(note, /feedbackPrivacy|feedbackFieldLabel|bugPrompt|ideaPrompt|Segmented|<Sheet\b/);
  assert.match(note, /placeholder=\{copy\.feedbackPrompt\}/);
  assert.match(note, /<Pill\s+key=\{option\.value\}\s+small/);
  assert.match(note, /<Button\s+mode="contained"\s+label=\{copy\.send\}/);
  // Closing keeps the words; only a sent message clears them.
  assert.match(note, /if \(sent\) setDraft\(\{ kind: null, message: "" \}\)/);
  // A tap beside the note closes it only while it is empty, and a sheet that
  // covers the avatar later takes it away.
  assert.match(note, /empty \|\| focused \? \(\s*<Pressable/);
  assert.match(note, /if \(open && covered && !wasCovered\.current\) closeFeedback\(\);/);
});

test("the avatar puts the note away instead of opening the menu over it, and the thanks comes out of it", () => {
  const shell = read("../src/features/map/view/ShellTopBar.tsx");
  assert.match(shell, /if \(ctx\.feedbackOpen\) ctx\.closeFeedback\(\);\s+else accountMenu\.set\(!accountMenuOpen\);/);
  assert.match(shell, /<FeedbackThanks language=\{ctx\.language\} topInset=\{ctx\.topUiInset\} \/>/);
  const hook = read("../src/features/moderation/useFeedbackForm.ts");
  assert.match(hook, /if \(input\.thanks\) input\.thanks\(\);\s+else input\.setSnack/);
  const thanks = read("../src/features/moderation/FeedbackThanks.tsx");
  assert.match(thanks, /AccessibilityInfo\.announceForAccessibility\(text\)/);
  assert.match(thanks, /usePopGrow\(true\)/);
});

test("the operator api covers reported, automatic, hidden and feedback queues", () => {
  const feedbackHook = read("../src/features/moderation/useFeedbackForm.ts");
  const adminApi = read("../src/lib/api/adminApi.ts");
  for (const endpoint of [
    "/api/admin/reports",
    "/api/admin/moderation/cases",
    "/api/admin/moderation/hidden",
    "/api/admin/feedback",
  ]) {
    assert.match(adminApi, new RegExp(endpoint.replaceAll("/", "\\/")));
  }
  assert.match(feedbackHook, /message_length: trimmed\.length/);
  assert.match(feedbackHook, /form_source: feedbackSource/);
  assert.match(feedbackHook, /feedback_form_opened/);
  assert.doesNotMatch(feedbackHook, /track\([^)]*message:\s*trimmed/s);
});

test("own profile keeps expired spots while ordinary lists still remove them", () => {
  const storage = read("../src/features/spots/storage.ts");
  const profile = read("../src/features/profile/useProfileContent.ts");
  const content = read("../src/features/profile/ProfileContent.tsx");
  const details = read("../src/features/map/view/FeedSpotDetails.tsx");

  assert.match(storage, /options\?\.includeExpired \|\| isSpotActive\(spot\)/);
  assert.match(profile, /includeExpired: profile\.mine/);
  assert.match(content, /<FeedSpotItem /);
  assert.match(details, /!isSpotActive\(spot\)/);
  assert.match(details, /t\.expiredSpot/);
});

test("operator alerts open the operator panel on the web, with copy in both languages", () => {
  const sheet = read("../src/features/notifications/NotificationsSheet.tsx");
  const webSheet = read("../webapp/src/features/settings/NotificationsSheet.tsx");
  const push = read("../src/features/notifications/usePushNotifications.ts");
  const webPush = read("../webapp/src/features/notifications/useWebPush.ts");
  const webLink = read("../webapp/src/features/notifications/operatorAlertLink.ts");
  const worker = read("../webapp/public/sw.js");

  const shared = read("../src/features/moderation/operatorInboxRequest.ts");
  assert.match(sheet, /Linking\.openURL\(operatorPanelLink\(operatorTab\)\)/);
  assert.match(push, /Linking\.openURL\(operatorPanelLink\(target\.tab\)\)/);
  assert.doesNotMatch(webSheet, /operator/i);
  assert.match(push + read("../src/features/notifications/pushTarget.ts"), /operatorTabFromPushData\(data\)/);
  assert.doesNotMatch(webPush, /requestOperatorInbox/);
  assert.match(webPush, /openOperatorPanel\(panelLink\)/);
  assert.match(webPush, /window\.location\.replace\(panelLink\)/);
  assert.match(shared, /OPERATOR_PANEL_URL = "https:\/\/admin\.be-spotted\.org\/"/);
  assert.match(shared, /#inbox\/\$\{tab\}/);
  assert.match(webLink, /operatorPanelLink\(tab\)/);
  assert.match(worker, /OPERATOR_PATHS = \["\/admin\/reports", "\/admin\/feedback", "\/admin\/automated"\]/);
  assert.match(worker, /renotify: Boolean\(operatorPath\)/);
  const titles = read("../src/features/map/notifications/notificationInbox.ts");
  for (const title of ["Nowe zgłoszenie", "Nowy feedback", "New report", "New feedback"]) {
    assert.ok(titles.includes(title), title);
  }
});
