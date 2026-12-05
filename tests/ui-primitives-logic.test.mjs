import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const load = (file) => import(new URL(`../src/ui/${file}`, import.meta.url).href);
const { colors } = await load("tokens/webTokens.ts");
const { buttonLook, hitSlopFor, BUTTON_SIZES } = await load("controls/buttonLook.ts");
const { withAlpha } = await load("theme/themeName.ts");
const { badgeText, showsBadge, initialOf } = await load("lists/labels.ts");
const { enqueueToast, dismissToast, currentToast, classifyToast, TOAST_SHOW_MS } = await load("overlays/toastQueue.ts");
const { alertLayout, Alert, attachAlertHost } = await load("overlays/alertQueue.ts");
const { menuPosition } = await load("overlays/menuPosition.ts");

const oled = colors.oled;
const light = colors.light;

test("the filled primary is purple with a white label, pressed darker, in every theme", () => {
  for (const theme of [oled, light]) {
    const look = buttonLook(theme, { mode: "contained" });
    assert.equal(look.background, "#4a18ae");
    assert.equal(look.text, "#ffffff");
    assert.equal(look.pressedLayer, theme.actionPrimaryPressed);
    assert.equal(look.border, null);
  }
});

test("disabled is one quiet look for every mode, never a paler purple", () => {
  for (const mode of ["contained", "tonal", "outlined", "text"]) {
    const look = buttonLook(oled, { mode, disabled: true });
    assert.equal(look.text, oled.textTertiary, mode);
    assert.equal(look.background, mode === "contained" || mode === "tonal" ? oled.surfaceHover : "transparent", mode);
    assert.equal(look.border, mode === "outlined" ? oled.border : null, mode);
  }
});

test("a working filled button keeps its look; other working buttons go quiet when disabled", () => {
  assert.equal(buttonLook(oled, { mode: "contained", disabled: true, loading: true }).background, oled.actionPrimary);
  assert.equal(buttonLook(oled, { mode: "outlined", disabled: true, loading: true }).text, oled.textTertiary);
  assert.equal(buttonLook(oled, { mode: "contained", loading: true }).background, oled.actionPrimary);
});

test("danger: red text, a red outline, and a red fill with canvas text", () => {
  assert.equal(buttonLook(light, { mode: "text", danger: true }).text, light.danger);
  const outlined = buttonLook(light, { mode: "outlined", danger: true });
  assert.equal(outlined.border, light.danger);
  assert.equal(outlined.text, light.danger);
  const filled = buttonLook(oled, { mode: "contained", danger: true });
  assert.equal(filled.background, oled.danger);
  assert.equal(filled.text, oled.canvas);
});

test("secondary buttons: outlined in the primary text, text buttons in the accent, 8% pressed layer", () => {
  const outlined = buttonLook(oled, { mode: "outlined" });
  assert.equal(outlined.text, oled.textPrimary);
  assert.equal(outlined.border, oled.borderStrong);
  assert.equal(outlined.pressedLayer, withAlpha(oled.textPrimary, 0.08));
  assert.equal(buttonLook(light, { mode: "text" }).text, light.accent);
});

test("button sizes follow controls.css and reach the 48dp target through hit slop", () => {
  assert.deepEqual(BUTTON_SIZES.regular, { minHeight: 40, paddingHorizontal: 16 });
  assert.deepEqual(BUTTON_SIZES.compact, { minHeight: 36, paddingHorizontal: 12 });
  assert.deepEqual(BUTTON_SIZES.pill, { minHeight: 36, paddingHorizontal: 16 });
  assert.deepEqual(hitSlopFor(0, 40, 48), { top: 4, bottom: 4, left: 24, right: 24 });
  assert.deepEqual(hitSlopFor(44, 44, 48), { top: 2, bottom: 2, left: 2, right: 2 });
  assert.deepEqual(hitSlopFor(52, 52, 48), { top: 0, bottom: 0, left: 0, right: 0 });
});

test("count badge: nothing at zero, the number up to nine, then 9+", () => {
  assert.equal(showsBadge(0), false);
  assert.equal(showsBadge(-1), false);
  assert.equal(showsBadge(Number.NaN), false);
  assert.equal(showsBadge(1), true);
  assert.equal(badgeText(1), "1");
  assert.equal(badgeText(9), "9");
  assert.equal(badgeText(10), "9+");
  assert.equal(badgeText(120), "9+");
});

test("an avatar's initial is one whole character", () => {
  assert.equal(initialOf("  ola"), "O");
  assert.equal(initialOf("łukasz"), "Ł");
  assert.equal(initialOf("😀 Ann"), "😀");
  assert.equal(initialOf(""), "");
});

test("toasts: one at a time, in order, a waiting text is not queued twice", () => {
  let queue = [];
  queue = enqueueToast(queue, { id: 1, text: "a", tone: "info" });
  queue = enqueueToast(queue, { id: 2, text: "b", tone: "error" });
  queue = enqueueToast(queue, { id: 3, text: "a", tone: "info" });
  assert.deepEqual(queue.map((item) => item.id), [1, 2]);
  assert.equal(currentToast(queue).id, 1);
  queue = dismissToast(queue, 1);
  assert.equal(currentToast(queue).id, 2);
  queue = enqueueToast(queue, { id: 4, text: "a", tone: "info" });
  assert.deepEqual(queue.map((item) => item.id), [2, 4]);
  assert.equal(currentToast(dismissToast(dismissToast(queue, 2), 4)), null);
  assert.equal(TOAST_SHOW_MS, 4000);
});

test("toast tone: the caller's tone wins, then the plugged classifier, else info", () => {
  const classify = (text) => (text === "done" ? "redundant" : text.startsWith("Nie") ? "error" : "info");
  assert.equal(classifyToast("done", classify, undefined), "redundant");
  assert.equal(classifyToast("Nie udało się", classify, undefined), "error");
  assert.equal(classifyToast("Nie udało się", classify, "info"), "info");
  assert.equal(classifyToast("anything", undefined, undefined), "info");
});

test("alert layout: one choice is the primary, more are rows, cancel is the secondary", () => {
  const cancel = { text: "Anuluj", style: "cancel" };
  const remove = { text: "Usuń", style: "destructive" };
  assert.deepEqual(alertLayout([cancel, remove]), { primary: remove, cancel, listed: [] });
  const reasons = [{ text: "Spam" }, { text: "Nękanie" }];
  assert.deepEqual(alertLayout([...reasons, cancel]), { primary: null, cancel, listed: reasons });
  assert.deepEqual(alertLayout([{ text: "OK" }]), { primary: { text: "OK" }, cancel: null, listed: [] });
});

test("alerts raised before the host mounts wait for it", () => {
  Alert.alert("first");
  const seen = [];
  const detach = attachAlertHost((request) => seen.push(request.title));
  Alert.alert("second", "body", [{ text: "OK" }]);
  assert.deepEqual(seen, ["first", "second"]);
  detach();
  Alert.alert("third");
  assert.deepEqual(seen, ["first", "second"]);
  const later = [];
  attachAlertHost((request) => later.push(request.title))();
  assert.deepEqual(later, ["third"]);
});

test("menu: under its button, right edges aligned, above it near the bottom, inside the window", () => {
  const window = { width: 390, height: 844 };
  const menu = { width: 200, height: 140 };
  assert.deepEqual(menuPosition({ x: 330, y: 10, width: 44, height: 44 }, menu, window), { top: 58, left: 174 });
  assert.deepEqual(menuPosition({ x: 330, y: 760, width: 44, height: 44 }, menu, window), { top: 616, left: 174 });
  assert.deepEqual(menuPosition({ x: 0, y: 10, width: 44, height: 44 }, menu, window), { top: 58, left: 8 });
  // A composer chip's menu lines up with the chip's start, still inside the window.
  assert.deepEqual(menuPosition({ x: 16, y: 700, width: 120, height: 36 }, menu, window, "start"), { top: 556, left: 16 });
  assert.deepEqual(menuPosition({ x: 300, y: 10, width: 80, height: 36 }, menu, window, "start"), { top: 50, left: 182 });
});
