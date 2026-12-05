import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { centerAboveSheet, composerSheetStops, COMPOSER_LEVELS } = await import(
  "../src/features/spots/composerSheetStops.ts"
);
const { cameraAboveComposer, placingWithForm } = await import("../src/features/map/slots/ComposerSlotPlacing.ts");

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the phone composer stops are the web's: the place row, 60% and full", () => {
  assert.deepEqual(COMPOSER_LEVELS, ["peek", "expanded", "full"]);
  assert.deepEqual(composerSheetStops(844, 24), { peek: 128, expanded: 506 });
  // A short screen keeps room for the form at the half stop.
  assert.deepEqual(composerSheetStops(600, 10), { peek: 114, expanded: 381 });
  assert.match(
    source("webapp/src/features/map/controller/useCoreController.ts"),
    /composerSheetStops\(windowHeight, bottomInset\)/,
  );
});

test("the new pin sits in the middle of the map above the sheet", () => {
  const pin = [17.0617, 51.1079];
  const [longitude, latitude] = centerAboveSheet(pin, 15, 500);
  assert.equal(longitude, pin[0]);
  // 250 points at zoom 15 near Wroclaw is about 383 m, about 0.00344 degrees.
  assert.ok(latitude < pin[1]);
  assert.ok(Math.abs(pin[1] - latitude - 0.00344) < 0.0001, String(pin[1] - latitude));
  assert.deepEqual(centerAboveSheet(pin, 15, 0), pin);

  const flights = [];
  const camera = cameraAboveComposer({ current: { flyTo: (target) => flights.push(target) } }, 844, 24);
  camera.current.flyTo({ center: pin, zoom: 15, duration: 450 });
  assert.deepEqual(flights[0], { center: centerAboveSheet(pin, 15, 506), zoom: 15, duration: 450 });
});

test("placing a pin opens the form in the same step", () => {
  const calls = [];
  const set = placingWithForm((value) => calls.push(["placing", value]), (value) => calls.push(["composer", value]));
  set(true);
  set(false);
  assert.deepEqual(calls, [["placing", true], ["composer", true], ["placing", false]]);
});

test("the app wires a one-step composer over a live map", () => {
  const screen = source("src/features/map/MapScreen.tsx");
  assert.match(screen, /isFullScreenOpen\(\{ authPromptOpen, composer: composer && !placing,/);
  assert.match(screen, /setPlacing: placingWithForm\(setPlacing, setComposer\)/);
  assert.match(screen, /onPictureProgress: composerSlot\.photoRow\.onProgress/);
  assert.match(screen, /queryKeys\.scheduledSpots\(currentUserId\)/);
  const state = source("src/features/map/slots/ComposerSlotState.ts");
  assert.match(state, /backToPlacement: slot\.composerBack/);
  assert.match(state, /platform: APP_PICTURES/);
  assert.match(state, /const composerDocked = composer && placing && !editingSpot;/);
  assert.match(state, /if \(composer\) return;[\s\S]*setPlacing\(false\);/);
  assert.equal(existsSync(new URL("../src/features/map/view/PlacementSection.tsx", import.meta.url)), false);
});

test("Back closes an open option, then raises a lowered sheet, then asks to discard", () => {
  const sheet = source("src/features/map/view/ComposerSheet.tsx");
  assert.match(sheet, /BackHandler\.addEventListener\("hardwareBackPress", \(\) => \{\s*setComposerOption\(null\);\s*return true;/);
  const state = source("src/features/map/slots/ComposerSlotState.ts");
  assert.match(state, /if \(composerDocked && composerLevel === "peek"\) return setComposerLevel\("expanded"\);\s*requestDiscardComposer\(\);/);
});

test("the sheet moves with transforms only and keeps the form above the keyboard", () => {
  const frame = source("src/features/map/view/ComposerSheetFrame.tsx");
  assert.match(frame, /transform: \[\{ translateY: offset\.value \}\]/);
  assert.match(frame, /height: sheetHeight\.value \+ SHADOW_ROOM \+ extra, transform/);
  assert.doesNotMatch(frame, /withTiming\(height|height: withTiming/);
  assert.match(frame, /<ImeKeyboardAvoidingView behavior="height"/);
  // Typing raises a docked sheet to its full stop, which ends at the keyboard.
  assert.match(source("src/features/map/view/ComposerSheet.tsx"), /if \(docked\) ctx\.setComposerLevel\("full"\);/);
});

test("no Paper or system date dialog in the composer files", () => {
  for (const path of [
    "src/features/map/view/ComposerSheet.tsx",
    "src/features/map/view/ComposerSheetFrame.tsx",
    "src/features/spots/ComposerCaptionField.tsx",
    "src/features/spots/ComposerMediaRow.tsx",
    "src/features/spots/ComposerOptionChips.tsx",
    "src/features/spots/ComposerOptionPanels.tsx",
    "src/features/spots/ComposerPlaceRow.tsx",
    "src/features/spots/composerChipMenus.ts",
    "src/ui/overlays/Menu.tsx",
  ]) {
    const text = source(path);
    assert.doesNotMatch(text, /react-native-paper|datetimepicker/, path);
    assert.doesNotMatch(text, /[–—]/, path);
  }
});

test("the app's chips are one button each and keep their width (web PR 847)", () => {
  const chips = source("src/features/spots/ComposerOptionChips.tsx");
  assert.match(chips, /<StableLabel align="start" text=\{chip\.text\} alternatives=\{chip\.alternatives\}/);
  assert.match(chips, /const HEIGHT = 36;/);
  assert.match(chips, /const SIDE = 12;/);
  assert.match(chips, /const ICON_SIZE = 18;/);
  assert.match(chips, /const ICON_GAP = 6;/);
  assert.equal((chips.match(/<Pressable/g) ?? []).length, 1, "no split chip");
  assert.doesNotMatch(chips, /name="close"|turnOff|turnOn|SLOT_WIDTH/);
  for (const gone of [
    "src/features/spots/EventTimeField.tsx",
    "src/features/spots/SpotTtlField.tsx",
    "src/features/spots/SchedulePublishField.tsx",
    "src/ui/dateTimePicker/QuickTimes.tsx",
    "src/ui/dateTimePicker/DateTimeField.tsx",
    "src/ui/controls/OptionChip.tsx",
  ]) {
    assert.equal(existsSync(new URL(`../${gone}`, import.meta.url)), false, gone);
  }
});

test("a value chip opens the shared menu on the chip, with the keyboard down first", () => {
  const chips = source("src/features/spots/ComposerOptionChips.tsx");
  assert.match(chips, /composerChipMenu\(\{ canSchedule, chip, ctx, lifetime, now, openPicker \}\)/);
  assert.match(chips, /onPress: pick/);
  assert.match(chips, /if \(!menu\) return chip\.onPress\?\.\(\);\s*Keyboard\.dismiss\(\);\s*setMenuOf\(open \? null : chip\.key\);/);
  assert.match(chips, /<Menu[\s\S]*?align="start"\s*follow\s*\/>/);
  // It says it opens a menu and whether the menu is open.
  assert.match(chips, /hint=\{disabledReason \?\? \(menu \? copy\.opensMenu : undefined\)\}/);
  assert.match(chips, /expanded: open,/);
  const menu = source("src/ui/overlays/Menu.tsx");
  assert.match(menu, /align = "end",\s*follow = false,/);
  const rows = source("src/ui/overlays/MenuRows.tsx");
  assert.match(rows, /accessibilityState=\{item\.checked === undefined \? undefined : \{ checked: item\.checked \}\}/);
  assert.match(rows, /\{item\.checked === undefined \? null : \(\s*<View style=\{\{ width: CHECK_SLOT \}\}>/);
  assert.match(rows, /item\.divided \?/);
  assert.match(rows, /: item\.icon \? \(/, "a single-choice row has no icon; other menus keep theirs");
  assert.match(menu, /AccessibilityInfo\.sendAccessibilityEvent\(checkedRef\.current, "focus"\)/);
  const follow = source("src/ui/overlays/useAnchorBox.ts");
  assert.match(follow, /still < SETTLED_FRAMES \|\| Keyboard\.isVisible\(\)/);
  assert.match(follow, /Keyboard\.addListener\("keyboardDidHide", wake\)/);
  assert.match(follow, /if \(!follow\) \{\s*return/, "other menus measure once, as before");
});

test("under the row: the picker only for Inny termin or a custom end, then one helper line", () => {
  const panels = source("src/features/spots/ComposerOptionPanels.tsx");
  assert.equal((panels.match(/<DateTimePanel/g) ?? []).length, 1);
  assert.match(panels, /composerOption === "event" && start !== null/);
  assert.match(panels, /composerOption === "lifetime" && lifetime\.custom && !lifetimeLocked/);
  assert.match(panels, /onClose=\{\(\) => setComposerOption\(null\)\}/);
  assert.equal((panels.match(/<OptionHelperLine/g) ?? []).length, 1);
  assert.match(panels, /copy\.laterAt\(formatEventStart\(publishTime, language, now\)\)[\s\S]*?copy\.eventAt\(formatEventStart\(start, language, now\)\)/);
  assert.match(panels, /\{moments\.map[\s\S]*?\{ends\}[\s\S]*?\{meetup \? safetyNote : null\}/);
  const sheet = source("src/features/map/view/ComposerSheet.tsx");
  assert.match(sheet, /const lifetime = useLifetimeChoice\(\{/);
  assert.match(sheet, /const ttlInvalid = !!lifetime\.problem && !\(ctx\.isMeetup && ctx\.meetupStartsAt\);/);
  assert.match(sheet, /if \(ttlInvalid\) return reveal\("lifetime"\);/);
  assert.match(sheet, /if \(composerError\.field === "publishAt"\) return reveal\("schedule"\);/);
});

test("a chip that does not apply keeps its outline and a tap brings its reason line up", () => {
  const chips = source("src/features/spots/ComposerOptionChips.tsx");
  assert.doesNotMatch(chips, /INERT_OPACITY|opacity: chip\.disabledReason/);
  assert.match(chips, /if \(disabledReason\) return onShowReason\(chip\.key, disabledReason\);/);
  const panels = source("src/features/spots/ComposerOptionPanels.tsx");
  assert.match(panels, /reasonShown \? colors\.textPrimary : colors\.textSecondary \}\}>\{copy\.anonymousIsPublic\}/);
  assert.match(panels, /endsShown=\{reasonShown === "lifetime"\}/);
  assert.match(panels, /onReveal\(\{ top, end: top \+ line\.height \}\)/);
  assert.match(
    source("src/features/map/view/ComposerSheet.tsx"),
    /onShowReason=\{\(chip, reason\) => \{\s*setReasonShown\(chip\);\s*AccessibilityInfo\.announceForAccessibility\(reason\);/,
  );
});

test("the place row is pin, name with a pencil, one locate button (web PR 758)", () => {
  const row = source("src/features/spots/ComposerPlaceRow.tsx");
  assert.doesNotMatch(row, /information-outline|privacyMore|movePlace/);
  assert.equal((row.match(/<IconButton/g) ?? []).length, 1);
  assert.match(row, /accessibilityLabel=\{`\$\{spoken\}, \$\{copy\.movePin\}`\}\s*onPress=\{place\.onLower\}/);
  assert.match(row, /<Icon name="pencil-outline" size=\{EDIT_ICON\}/);
  assert.match(row, /const privacyShown = !postedBefore \|\| barePoint;/);
});

test("an option that opens below the view scrolls the form just enough", async () => {
  const { revealDistance } = await import("../src/features/spots/formReveal.ts");
  // Fits: nothing moves.
  assert.equal(revealDistance({ top: 100, end: 300 }, 0, 400), 0);
  // Ends below: scroll to show its end and 16 more.
  assert.equal(revealDistance({ top: 200, end: 500 }, 0, 400), 116);
  // Taller than the view: never past its start.
  assert.equal(revealDistance({ top: 200, end: 900 }, 0, 400), 184);
});
