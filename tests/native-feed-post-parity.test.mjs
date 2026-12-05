import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { eventTagParts } = await import("../src/features/spots/eventTagParts.ts");
const { toastAnchor, toastShown, TOAST_PLACEMENT } = await import("../src/ui/overlays/toastAnchor.ts");

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("a card's event tag gives way by whole parts: the label, then the weekday", () => {
  assert.deepEqual(eventTagParts("Wydarzenie · czw. 26 lis, 22:00"), ["26 lis, 22:00", "czw. ", "Wydarzenie · "]);
  assert.deepEqual(eventTagParts("Event · today 18:00"), ["today 18:00", "Event · "]);
  assert.deepEqual(eventTagParts("Wydarzenie"), ["Wydarzenie"]);
  const web = source("webapp/src/features/map/FeedCardStatus.tsx");
  assert.match(web, /import \{ eventTagParts \} from "@shared\/features\/spots\/eventTagParts";/);
  const card = source("src/features/map/view/FeedCardStatus.tsx");
  assert.match(card, /eventTagParts\(tag\)\.map/);
  assert.match(card, /flexDirection: "row-reverse", flexWrap: "wrap"/);
});

test("an event's own text sits beside its tag, and the post keeps one order", () => {
  const tag = source("src/features/spots/EventTag.tsx");
  assert.match(tag, /const note = eventNoteOf\(spot\);/);
  assert.match(tag, /\{`· \$\{note\}`\}/);
  const body = source("src/features/map/postDetail/PostDetailBody.tsx");
  assert.doesNotMatch(body, /eventNoteOf|calendar-text-outline/);
  const at = (needle) => body.indexOf(needle);
  assert.ok(at("<EventTag") < at("{pills}"));
  assert.ok(at("{pills}") < at("<PostMedia"));
  assert.ok(at("<PostMedia") < at("{meetupSafetyNote}"));
  assert.ok(at("{meetupSafetyNote}") < at("{meta}"));
});

test("a feed row has one status line, then the tags, then the media", () => {
  const row = source("src/features/map/view/FeedSpotItem.tsx");
  assert.ok(row.indexOf("<FeedSpotStatus") < row.indexOf("<FeedSpotTags"));
  assert.ok(row.indexOf("<FeedSpotTags") < row.indexOf("<FeedSpotMedia"));
  assert.doesNotMatch(row, /<EventTag/);
  assert.match(source("src/features/map/view/FeedSpotDetails.tsx"), /\{spot\.isMeetup \? <EventTag spot=\{spot\}/);
});

test("a card with no status line gives its room to a third line of text", () => {
  const card = source("src/features/map/view/FeedCard.tsx");
  assert.match(card, /const status = hasCardStatus\(item, language\);/);
  assert.match(card, /numberOfLines=\{status \? 2 : 3\}/);
  assert.match(card, /\{status \? <FeedCardStatus/);
});

test("the strip under the cards covers the list kept under them", () => {
  const section = source("src/features/map/view/FeedSection.tsx");
  assert.match(section, /height: cardsHeight \+ bottomUiInset, backgroundColor: colors\.canvas/);
});

test("the empty state is left aligned, its action 12px under the text", () => {
  const empty = source("src/ui/lists/EmptyState.tsx");
  assert.match(empty, /\{ alignItems: "flex-start", gap: space\[3\] \}/);
  assert.match(empty, /paddingVertical: space\[5\], paddingHorizontal: space\[4\]/);
  assert.doesNotMatch(empty, /textAlign: "center"|justifyContent: "space-between"/);
});

test("the toast anchor follows the layout and tells the list fade a toast shows", () => {
  const seen = [];
  const stop = toastAnchor.subscribe(() => seen.push(toastAnchor.get()));
  toastAnchor.set({ kind: "cards", cardsTop: 200 });
  toastAnchor.set({ kind: "cards", cardsTop: 200 });
  toastAnchor.set({ kind: "composer" });
  toastAnchor.set({ kind: "list" });
  stop();
  assert.deepEqual(seen.map((anchor) => anchor.kind), ["cards", "composer", "list"]);
  assert.equal(TOAST_PLACEMENT.cardsGap, 12);
  assert.equal(TOAST_PLACEMENT.cardsRight, 84);
  assert.equal(TOAST_PLACEMENT.listBottom, 88);
  toastShown.set(true);
  assert.equal(toastShown.get(), true);
  toastShown.set(false);

  const host = source("src/ui/overlays/ToastHost.tsx");
  assert.match(host, /useSyncExternalStore\(toastAnchor\.subscribe, toastAnchor\.get\)/);
  assert.match(host, /toastShown\.set\(shown\)/);
  assert.match(host, /borderColor: colors\.borderStrong/);
  const section = source("src/features/map/view/FeedSection.tsx");
  assert.match(source("src/features/map/view/MapScreenView.tsx"), /toastAnchor\.set\(placing \? \{ kind: "composer" \} : toastOverCards \? \{ kind: "cards", cardsTop \} : \{ kind: "list" \}\)/);
  assert.match(section, /opacity: mapState \? 0 : 1 \}\]\}\s*>\s*<FeedListFade bottomInset=\{bottomUiInset\} \/>/);
  const fade = source("src/features/map/view/FeedListFade.tsx");
  assert.match(fade, /FADE = \{ height: 112, solidAt: "72%" \}/);
  assert.match(fade, /TOAST_FADE = \{ height: 184, solidAt: "24%" \}/);
});

test("the reply field sends with a round icon, so the field keeps its width", () => {
  const composer = source("src/features/map/replies/ReplyComposer.tsx");
  assert.match(composer, /icon="send"\s+iconOnly/);
  assert.match(source("src/ui/controls/Button.tsx"), /ICON_ONLY = \{ box: 44, icon: 20 \}/);
});

test("everyone's heart takes the author's slot width", () => {
  const like = source("src/features/spots/actions/LikeButton.tsx");
  assert.match(like, /if \(!own\) \{[\s\S]*?<View style=\{\{ width: slot,/);
});

test("closing a topic list gives back the card row it replaced", () => {
  const row = source("src/features/map/view/FeedCardRow.tsx");
  assert.match(row, /if \(topic && !wasTopic\) beforeTopic\.current = \{ key: seenRestart\.current, \.\.\.inViewRef\.current, camera: mapView\.getCamera\(\) \};/);
  assert.match(row, /beforeTopic\.current\?\.key === restartKey/);
  assert.match(source("src/features/map/view/FeedSection.tsx"), /topic=\{!!topicFromHubId\(listCtx\.activeHubId\)\}/);
});
