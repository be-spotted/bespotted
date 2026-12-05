import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the profile header takes the name over only after the page's name scrolled away", () => {
  const sheet = source("src/features/map/view/ProfileSheet.tsx");
  assert.match(sheet, /const shown = partial \|\| scrollY\.value >= nameBottom\.value \? 1 : 0;/);
  assert.match(sheet, /titleStyle=\{titleStyle\}/);
  assert.match(sheet, /onNameBottom=\{\(y\) => \{\s*nameBottom\.value = y;/);
  assert.match(sheet, /\{!profile\.mine \? <MoreMenuButton/);
  assert.match(source("src/ui/overlays/Sheet.tsx"), /<Animated\.View style=\{\[\{ flex: 1, minWidth: 0, justifyContent: "center", paddingLeft: space\[1\] \}, titleStyle\]\}>/);
});

test("a profile still loading shows one placeholder row; no cover means no cover box", () => {
  const sheet = source("src/features/map/view/ProfileSheet.tsx");
  assert.match(sheet, /\{partial \? \(\s*<RowSkeleton label=\{SHELL_COPY\[language\]\.loading\} shape="row" rows=\{1\} \/>/);
  const header = source("src/features/profile/ProfileHeader.tsx");
  assert.match(header, /const hasCover = !!\(props\.coverPicture \|\| profile\.coverUrl\);/);
  assert.match(header, /\{hasCover \? \(\s*<ProfileCover/);
  assert.match(header, /marginTop: hasCover \? -OVERLAP : space\[4\]/);
  assert.match(header, /const NO_COVER_AVATAR = 72;/);
  // The message button and the follow pill share one 40px height.
  assert.match(header, /const ACTION_HEIGHT = 40;/);
  assert.match(header, /<FollowButton person=\{profile\} copy=\{copy\} onToggle=\{props\.onFollow\} style=\{\{ minHeight: ACTION_HEIGHT, height: ACTION_HEIGHT \}\} \/>/);
});

test("the profile editor changes each picture with a camera button on it", () => {
  const editor = source("src/features/profile/EditProfileSheet.tsx");
  assert.equal((editor.match(/<PhotoBadge/g) ?? []).length, 2);
  assert.match(editor, /<Icon name="camera-outline"/);
  assert.match(editor, /<Button size="compact" label=\{t\.removeAvatar\}/);
  assert.doesNotMatch(editor, /label=\{t\.changeCover\}\s*loading/);
});

test("messages refresh sits in the header through MoreMenuButton", () => {
  const sheet = source("src/features/messages/MessagesSheet.tsx");
  assert.match(sheet, /<MoreMenuButton label=\{POST_VIEW_COPY\[ctx\.language\]\.more\} items=\{\[\{ key: "refresh", label: copy\.refresh/);
  assert.doesNotMatch(sheet, /<IconButton icon="refresh"/);
});

test("a guest reads the rules with the date this device accepted them, as on the web", () => {
  const slot = source("src/features/map/slots/LegalSlot.tsx");
  assert.match(slot, /const reading = ctx\.readOnlyGuest \|\| \(!ctx\.legalGateOpen && !!ctx\.legalAcceptedAt\);/);
  const sheet = source("src/features/map/view/LegalSheet.tsx");
  assert.match(sheet, /const acceptedAt = ctx\.readOnlyGuest \? ctx\.guestLegalAcceptedAt : ctx\.legalAcceptedAt;/);
  const page = source("src/features/map/view/SettingsPrivacyPage.tsx");
  assert.match(page, /const missing = ctx\.readOnlyGuest \? t\.legalStatusGuest : t\.legalStatusMissing;/);
});

test("report puts the length counter at the end of the help line, the feedback note at the end of its status line", () => {
  const field = source("src/ui/controls/TextField.tsx");
  assert.match(field, /counter\?: string \| null;/);
  const report = source("src/features/moderation/ReportSheet.tsx");
  assert.match(report, /label=\{draft\.illegal \? t\.reportDetailsLabel : t\.reportNoteLabel\}/);
  assert.match(report, /counter=\{`\$\{details\.length\}\/\$\{REPORT_DETAILS_MAX\}`\}/);
  assert.match(source("src/features/moderation/FeedbackNote.tsx"), /\{counter \? <Text style=\{\[type\.caption, styles\.counter/);
});

test("the sign-in prompt offers report without an account as a quiet third action", () => {
  const dialog = source("src/ui/overlays/Dialog.tsx");
  assert.match(dialog, /\{tertiary \? <DialogButton action=\{tertiary\} mode="text" equal=\{false\} \/> : null\}/);
  const prompt = source("src/features/auth/SignInPrompt.tsx");
  assert.match(prompt, /LEGAL_LINK_LABEL\[language\]\.report/);
  assert.doesNotMatch(prompt, /documents=\{\["report"\]\}/);
});

test("a notification title outranks its text; a quoted notice skips the content line", () => {
  const row = source("src/features/notifications/NotificationRow.tsx");
  assert.match(row, /fontWeight: unread \? "700" : "600"/);
  assert.match(row, /color: strongCaption \? colors\.textPrimary : colors\.textSecondary/);
  const notice = source("src/features/notifications/ModerationNotice.tsx");
  assert.match(notice, /\{info\?\.preview && !text\.quoted \? \(/);
  assert.match(notice, /strongCaption=\{false\}/);
});
