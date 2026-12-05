import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { composerChipMenu } = await import("../src/features/spots/composerChipMenus.ts");
const { composerChipMenu: webChipMenu } = await import(new URL("../webapp/src/features/spots/composerChipMenus.ts", import.meta.url).href);
const { composerChips } = await import("../src/features/spots/composerChips.ts");
const { COPY } = await import("../src/i18n/copy.ts");
const { DEFAULT_SPOT_TTL_HOURS } = await import("../src/lib/configConstants.ts");

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");
const NOW = new Date(2026, 10, 21, 12, 0).getTime();

function setup(over = {}) {
  const calls = [];
  const record = (name) => (value) => calls.push([name, value]);
  const ctx = {
    t: COPY.pl, language: "pl", editingSpot: null, composerOption: null, setComposerOption: record("composerOption"),
    publishAt: null, setPublishAt: record("publishAt"), isMeetup: false, setIsMeetup: record("isMeetup"), meetupAt: "",
    meetupStartsAt: null, setMeetupStartsAt: record("meetupStartsAt"), isAnonymous: false, setIsAnonymous: record("isAnonymous"),
    spotTtlHours: DEFAULT_SPOT_TTL_HOURS, spotVisibility: "public", setSpotVisibility: record("visibility"), ...over.ctx,
  };
  const lifetime = {
    custom: false, end: 0, start: NOW, customEnd: null, problem: null,
    pickPreset: record("preset"), pickCustom: () => calls.push(["custom"]), pickEnd: record("end"), ...over.lifetime,
  };
  const input = (key) => ({ canSchedule: true, chip: { key }, ctx, lifetime, now: NOW, openPicker: record("picker") });
  const menu = (key) => composerChipMenu(input(key));
  return { calls, ctx, input, menu };
}
const rows = (menu) => menu.rows.map((item) => `${item.checked ? "*" : ""}${item.label}`);
const row = (menu, label) => menu.rows.find((item) => item.label === label);

test("the Event menu: quick times, Inny termin…, then the off row checked while off", () => {
  const { calls, menu } = setup();
  const event = menu("event");
  assert.deepEqual(rows(event), ["Dziś 18:00", "Jutro 18:00", "Inny termin…", "*Bez wydarzenia"]);
  assert.equal(row(event, "Bez wydarzenia").divided, true);
  row(event, "Jutro 18:00").pick();
  assert.deepEqual(calls, [
    ["isMeetup", true],
    ["meetupStartsAt", new Date(2026, 10, 22, 18, 0).toISOString()],
    ["picker", null],
  ]);
});

test("Inny termin… is checked for a time that is no quick time, and opens the picker", () => {
  const start = new Date(2026, 10, 25, 20, 30).toISOString();
  const { calls, menu } = setup({ ctx: { isMeetup: true, meetupStartsAt: start } });
  const event = menu("event");
  assert.deepEqual(rows(event), ["Dziś 18:00", "Jutro 18:00", "*Inny termin…", "Bez wydarzenia"]);
  row(event, "Inny termin…").pick();
  assert.deepEqual(calls, [["picker", "event"]], "a set time stays as it is");
  row(event, "Bez wydarzenia").pick();
  assert.deepEqual(calls.slice(1), [["isMeetup", false], ["meetupStartsAt", null], ["picker", null]]);
});

test("the Later menu turns the plan on with a time and off with Publikuj od razu", () => {
  const { calls, menu } = setup();
  const later = menu("later");
  assert.deepEqual(rows(later), ["Dziś wieczorem 18:00", "Jutro 09:00", "Za tydzień", "Inny termin…", "*Publikuj od razu"]);
  row(later, "Inny termin…").pick();
  assert.equal(calls[0][0], "publishAt");
  assert.deepEqual(calls[1], ["picker", "schedule"]);
  const planned = setup({ ctx: { publishAt: new Date(2026, 10, 22, 9, 0).toISOString() } }).menu("later");
  assert.deepEqual(rows(planned), ["Dziś wieczorem 18:00", "*Jutro 09:00", "Za tydzień", "Inny termin…", "Publikuj od razu"]);
});

test("the lifetime menu checks one preset, or the custom end that opens the picker", () => {
  const { calls, menu } = setup({ ctx: { spotTtlHours: 14 * 24 } });
  const lifetime = menu("lifetime");
  assert.deepEqual(rows(lifetime), ["12 h", "1 dzień", "3 dni", "*2 tyg.", "1 mies.", "Własny…"]);
  row(lifetime, "Własny…").pick();
  assert.deepEqual(calls, [["custom"], ["picker", "lifetime"]]);
  const custom = setup({ lifetime: { custom: true } }).menu("lifetime");
  assert.equal(rows(custom).filter((label) => label.startsWith("*")).join(), "*Własny…");
});

test("the visibility menu has two single-choice rows; Anonimowo has no menu", () => {
  const { calls, menu } = setup({ ctx: { spotVisibility: "followers" } });
  const visibility = menu("visibility");
  assert.deepEqual(rows(visibility), ["Publiczny", "*Obserwujący"]);
  row(visibility, "Publiczny").pick();
  assert.deepEqual(calls, [["visibility", "public"]]);
  assert.equal(menu("anonymous"), null);
});

test("the web maps the shared rows to its Menu items one to one", () => {
  const { calls, input, menu } = setup();
  const shared = menu("event");
  const web = webChipMenu(input("event"));
  assert.equal(web.label, shared.label);
  assert.deepEqual(
    web.items.map(({ key, label, checked, divided }) => ({ key, label, checked, divided })),
    shared.rows.map(({ key, label, checked, divided }) => ({ key, label, checked, divided })),
  );
  web.items.find((item) => item.key === "off").run();
  assert.deepEqual(calls, [["isMeetup", false], ["meetupStartsAt", null], ["picker", null]]);
  assert.equal(webChipMenu(input("anonymous")), null);
});

test("the chips keep only what the menus need: no split chip, no turn on or off", () => {
  const { ctx } = setup();
  for (const chip of composerChips({ canSchedule: true, ctx, customEnd: null, now: NOW })) {
    for (const gone of ["turnOn", "turnOff", "option", "reasonOption"]) assert.equal(chip[gone], undefined, `${chip.key}.${gone}`);
    assert.equal(typeof chip.onPress === "function", chip.key === "anonymous", chip.key);
  }
  const model = read("../src/features/spots/composerChipMenus.ts");
  assert.doesNotMatch(model, /react-native|document\.|window\./, "the shared model is platform free");
});

test("Menu gains checked rows and chip anchoring without changing the other menus", () => {
  const source = read("../webapp/src/ui/Menu.tsx");
  assert.match(source, /role=\{item\.checked === undefined \? "menuitem" : "menuitemradio"\}/);
  assert.match(source, /aria-checked=\{item\.checked\}/);
  assert.match(source, /align = "end",\s*follow = false,/);
  // Without follow a resize or a scroll still closes the menu.
  assert.match(source, /const onMove = \(\) => \{\s*if \(!follow\) onClose\(false\);/);
});
