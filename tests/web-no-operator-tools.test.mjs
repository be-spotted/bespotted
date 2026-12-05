import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { register } from "node:module";
import { join, relative } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

register("./support/ts-extension-loader.mjs", import.meta.url);

// The operator works in the operator panel (admin/). The web app has no
// operator code: it never asks whether the account is an operator and shows
// an operator the same screens as any signed-in user. Two things remain, and
// neither checks a role: a tap on an operator alert push opens the panel,
// and the "Shadowban" label shows where the API marks a post or reply
// `authorShadowed` (it does so only for the operator, in the signed-in feed
// and replies, see backend/src/tests/admin/shadowban/reads.rs).
const WEB_SRC = fileURLToPath(new URL("../webapp/src/", import.meta.url));
const ALERT_LINK = "features/notifications/operatorAlertLink.ts";
const SHADOW_LABEL_FILES = ["features/spots/ReplyRow.tsx", "features/spots/SpotDetailSheet.tsx"];

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

const files = walk(WEB_SRC).map((path) => relative(WEB_SRC, path));
const sources = files
  .filter((file) => /\.(tsx?|css)$/.test(file))
  .map((file) => ({ file, text: readFileSync(join(WEB_SRC, file), "utf8") }));

test("the web app imports no moderation inbox, decision, admin or place editor module", () => {
  const banned =
    /from ["'][^"']*(features\/moderation\/(useTrustAndSupportPanels|inboxModel|quickDecision|reviewModerationItem|accountBanDraft|moderationRules|ModerationInbox|DecisionPanel|AccountBanForm|HideGroundPicker|SettingsSupportSection)|lib\/api\/adminApi|placeHubAdminCopy|\/admin\/)/;
  for (const { file, text } of sources) assert.doesNotMatch(text, banned, file);
});

test("the web app keeps only the user side of moderation and no place editor files", () => {
  assert.deepEqual(readdirSync(join(WEB_SRC, "features/moderation")).sort(), ["FeedbackNote.tsx", "FeedbackThanks.tsx", "ReportSheet.tsx", "feedbackAnchor.ts"]);
  for (const file of files) {
    assert.doesNotMatch(file, /HubEditor|PlaceHubsPage|PlaceHubAdmin|PlaceHubFlash|AdminContent|OperatorStats/, file);
  }
});

test("no operator role check, state or action anywhere in the web app", () => {
  const operator = new RegExp(
    [
      /\bisAdmin\b/,
      /adminStatus/,
      /\.admin\.\w+/,
      /\/api\/admin/,
      /canBanAccounts/,
      /moderationOpen|openModeration|moderationTab|reviewModerationItem/,
      /adminTarget|openAdminAction|requestOperatorInbox|operatorAlertTitle/,
      /placeHub(Draft|Editing|Saving|Actions|Flash)|PlaceHubDraft|startNewPlace|openPlaceHubs|showPlaceHubOnMap/,
      /\b(save|remove|edit)PlaceHub(Draft|Override)\b/,
      /placeHubs\.(create|update|remove)\b/,
      /hub-editing|hub-editor|place-hub-form|operator-stats|moderation-(tabs|card|decision|quick|ban-form|rules)\b/,
    ]
      .map((pattern) => pattern.source)
      .join("|"),
  );
  for (const { file, text } of sources) assert.doesNotMatch(text, operator, file);
});

test("the Shadowban label follows the API's mark on the content, never a role", () => {
  for (const { file, text } of sources) {
    if (SHADOW_LABEL_FILES.includes(file)) {
      assert.match(text, /\{(selected|item)\.authorShadowed \? \(/, file);
    } else {
      assert.doesNotMatch(text, /authorShadowed|accountShadowed/, file);
    }
  }
});

test("operator alerts only route a push tap to the panel", async () => {
  for (const { file, text } of sources) {
    if (file === ALERT_LINK) continue;
    assert.doesNotMatch(text, /admin\.be-spotted\.org|operatorTabFromPath|OPERATOR_PUSH_PATHS/, file);
  }
  const core = sources.find((source) => source.file === "features/map/controller/useCoreController.ts").text;
  assert.match(core, /includeOperator: false,/);
  const { panelLinkForPushPath, OPERATOR_PANEL_URL } = await import(
    new URL(`../webapp/src/${ALERT_LINK}`, import.meta.url).href
  );
  assert.equal(OPERATOR_PANEL_URL, "https://admin.be-spotted.org/");
  assert.equal(panelLinkForPushPath("/admin/reports"), "https://admin.be-spotted.org/#inbox/reports");
  assert.equal(panelLinkForPushPath("/admin/feedback"), "https://admin.be-spotted.org/#inbox/feedback");
  assert.equal(panelLinkForPushPath("/admin/automated"), "https://admin.be-spotted.org/#inbox/automated");
  for (const path of ["/", "/spots/abc", "/notifications", "/admin", "/admin/hidden"]) {
    assert.equal(panelLinkForPushPath(path), null, path);
  }
});
