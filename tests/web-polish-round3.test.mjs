import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { composerChips } = await import("../src/features/spots/composerChips.ts");
const { COPY } = await import("../src/i18n/copy.ts");
const { DEFAULT_SPOT_TTL_HOURS } = await import("../src/lib/configConstants.ts");

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");
const noop = () => undefined;
const chips = (over = {}) => {
  const ctx = {
    t: COPY.pl, language: "pl", editingSpot: null, composerOption: null, setComposerOption: noop,
    publishAt: null, setPublishAt: noop, isMeetup: false, setIsMeetup: noop, meetupAt: "", meetupStartsAt: null,
    setMeetupStartsAt: noop, isAnonymous: false, setIsAnonymous: noop, spotTtlHours: DEFAULT_SPOT_TTL_HOURS,
    spotVisibility: "public", setSpotVisibility: noop, ...over,
  };
  const now = new Date(2026, 10, 21, 12, 0).getTime();
  return Object.fromEntries(composerChips({ canSchedule: true, ctx, customEnd: null, now }).map((chip) => [chip.key, chip]));
};

test("composer chips have two looks: the outline for a default, the fill once changed", () => {
  const plain = chips();
  assert.equal(plain.visibility.selected, false);
  assert.equal(plain.lifetime.selected, false);
  assert.equal(chips({ spotVisibility: "followers" }).visibility.selected, true);
  assert.equal(chips({ spotTtlHours: 24 }).lifetime.selected, true);
  assert.equal(chips({ isAnonymous: true, spotVisibility: "followers" }).visibility.selected, false, "anonymous is always public");
});

test("Event and Later show only their name; the picked moment starts the helper line", () => {
  const start = new Date(2026, 10, 21, 18, 0).toISOString();
  const event = chips({ isMeetup: true, meetupStartsAt: start, publishAt: start });
  assert.equal(event.event.text, "Wydarzenie");
  assert.deepEqual(event.event.alternatives, ["Wydarzenie"]);
  assert.equal(event.later.text, "Później");
  assert.match(event.event.label, /18:00/, "the label still says the time");
  assert.equal(event.lifetime.text, "6 h po starcie");
  assert.ok(event.lifetime.disabledReason);
  assert.match(
    read("../webapp/src/features/spots/ComposerOptionPanels.tsx"),
    /copy\.laterAt\(formatEventStart\(publishTime, language, now\)\)[\s\S]*?copy\.eventAt\(formatEventStart\(start, language, now\)\)/,
  );
});

test("a composer chip that does not apply keeps the outline and shows why on a tap", () => {
  const css = read("../webapp/src/styles/composer.css");
  assert.doesNotMatch(css, /\.composer-option-chip\.inert/);
  const row = read("../webapp/src/features/spots/ComposerOptionChips.tsx");
  assert.match(row, /if \(chip\.disabledReason\) \{\s*const line = document\.querySelector<HTMLElement>\(`\[data-reason="\$\{chip\.key\}"\]`\);\s*line\?\.focus/);
  // The locked lifetime brings up when the event's post disappears; the
  // visibility of an anonymous post brings up why it is public.
  const panels = read("../webapp/src/features/spots/ComposerOptionPanels.tsx");
  assert.match(panels, /data-reason="lifetime"/);
  assert.match(panels, /data-reason="visibility"/);
});

test("a value chip opens its menu under the finger, attached to the chip", () => {
  const row = read("../webapp/src/features/spots/ComposerOptionChips.tsx");
  assert.match(row, /aria-haspopup=\{menu \? "menu" : undefined\}/);
  assert.match(row, /<Menu[\s\S]*?align="start"\s*follow\s*\/>/);
  assert.match(read("../webapp/src/styles/composer.css"), /\.option-chip \{[^}]*-webkit-tap-highlight-color: transparent;/);
});

test("a row's small lines keep one order: status, then tags, then media", () => {
  const row = read("../webapp/src/features/map/FeedSpotItem.tsx");
  const status = row.indexOf('className="post-status"');
  assert.ok(status > 0 && status < row.indexOf('className="post-tags"') && row.indexOf('className="post-tags"') < row.indexOf("<SpotMedia"));
  assert.ok(row.indexOf("<EventTag") > status, "the event time is in the status line");
});

test("small polish: reply send icon, viewer fade, Messages refresh in more, post glyph in search", () => {
  assert.match(read("../webapp/src/styles/spotDetail.css"), /\.reply-composer \.reply-send \{[^}]*border-radius: 50%/);
  assert.match(read("../webapp/src/ui/PhotoViewer.tsx"), /onLoad=\{\(event\) => event\.currentTarget\.classList\.add\("ready"\)\}/);
  const messages = read("../webapp/src/features/messages/MessagesSheet.tsx");
  assert.match(messages, /<MoreMenuButton/);
  assert.doesNotMatch(messages, /<IconButton/);
  assert.match(read("../webapp/src/features/map/SearchSuggestionList.tsx"), /spot: mdiMessageTextOutline/);
});

test("the open pin of the card in view is drawn again when its picture arrives", () => {
  const marker = read("../webapp/src/features/map/useOpenSpotMarker.ts");
  // In place, so a landing in progress keeps its canvas (playPinLanding.ts).
  assert.match(marker, /onPinPictureReady\(\(picture\) => \{[\s\S]*redrawSpotPin\(canvas, entry\.look\)/);
  assert.match(marker, /stopPictures\(\);/);
});
