import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

// The time rules are about the browser's own zone, so the tests pin one with
// daylight saving time. Node reads TZ again when it is set.
process.env.TZ = "Europe/Warsaw";

register("./support/ts-extension-loader.mjs", import.meta.url);
// The media helpers pull in Expo, which Node cannot load. No test here sends media.
const mediaStub = `data:text/javascript,${encodeURIComponent(
  "export const externalAvatarUrlForForm = () => null;" +
    "export const mediaBlobForForm = async () => { throw new Error('no media in this test'); };",
)}`;
const mediaStubLoader = `export async function resolve(specifier, context, next) {
  return /\\/lib\\/media$/.test(specifier)
    ? { url: ${JSON.stringify(mediaStub)}, shortCircuit: true }
    : next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(mediaStubLoader)}`);

const {
  defaultPublishAt,
  formatPublishAt,
  MAX_SCHEDULE_AHEAD_DAYS,
  publishAtProblem,
  SCHEDULE_COPY,
} = await import("../src/features/spots/schedule.ts");
const { createBespottedApiClient } = await import("../src/lib/api/client.ts");
const { publishSpot, scheduleSpot } = await import("../src/features/spots/publishSpot.ts");

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const NOW = new Date("2026-11-12T10:20:00Z").getTime();
const at = (offset) => new Date(NOW + offset).toISOString();

test("a publish time must be a few minutes to a month ahead", () => {
  assert.equal(publishAtProblem("not a date", NOW), "invalid");
  assert.equal(publishAtProblem(at(-MINUTE), NOW), "too_soon");
  assert.equal(publishAtProblem(at(MINUTE), NOW), "too_soon");
  assert.equal(publishAtProblem(at(5 * MINUTE), NOW), null);
  assert.equal(publishAtProblem(at(MAX_SCHEDULE_AHEAD_DAYS * DAY - 5 * MINUTE), NOW), null);
  assert.equal(publishAtProblem(at(MAX_SCHEDULE_AHEAD_DAYS * DAY), NOW), "too_far");
});

test("the first offered time is a full hour the server accepts", () => {
  for (const offset of [0, 29 * MINUTE, 31 * MINUTE, 59 * MINUTE]) {
    const now = NOW + offset;
    const offered = defaultPublishAt(now);
    const date = new Date(offered);
    assert.equal(date.getMinutes(), 0);
    assert.equal(date.getSeconds(), 0);
    assert.equal(publishAtProblem(offered, now), null);
    assert.ok(date.getTime() - now >= 30 * MINUTE);
    assert.ok(date.getTime() - now <= 91 * MINUTE);
  }
});

test("the publish time reads as a date with an hour in both languages", () => {
  const iso = at(DAY);
  for (const language of ["pl", "en"]) {
    const text = formatPublishAt(iso, language);
    assert.match(text, /\d{2}:\d{2}/);
    assert.ok(SCHEDULE_COPY[language].scheduled(text).includes(text));
    assert.ok(SCHEDULE_COPY[language].publishesAt(text).includes(text));
  }
  assert.equal(formatPublishAt("nonsense", "pl"), "");
  assert.deepEqual(Object.keys(SCHEDULE_COPY.pl).sort(), Object.keys(SCHEDULE_COPY.en).sort());
  assert.doesNotMatch(JSON.stringify(SCHEDULE_COPY), /[–—]/);
});

test("the client plans, lists and cancels through the scheduled routes", async () => {
  const calls = [];
  const api = createBespottedApiClient({
    baseUrl: "https://api.test",
    getToken: async () => "jwt",
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), method: init?.method ?? "GET" });
      return new Response(JSON.stringify(init?.method === "POST" ? { id: "s1" } : []), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  });
  const form = new FormData();
  form.append("publish_at", at(DAY));

  assert.deepEqual(await api.spots.schedule(form), { id: "s1" });
  assert.deepEqual(await api.spots.scheduled(), []);
  await api.spots.cancelScheduled("a/b");

  assert.deepEqual(calls, [
    { url: "https://api.test/api/spots/scheduled", method: "POST" },
    { url: "https://api.test/api/spots/scheduled", method: "GET" },
    { url: "https://api.test/api/spots/scheduled/a%2Fb", method: "DELETE" },
  ]);
});

test("a draft is sent to the route that matches how it is published", async () => {
  const sent = [];
  const api = {
    spots: {
      create: async (form) => (sent.push(["create", form]), { id: "spot" }),
      schedule: async (form) => (sent.push(["schedule", form]), { id: "planned" }),
    },
  };
  const options = {
    api,
    authorAvatar: null,
    authorName: "Ada",
    preparedTopics: "kawa",
    draft: {
      coordinate: [17.06, 51.1],
      placeName: null,
      caption: " Kawa o ósmej ",
      topics: "kawa",
      isMeetup: false,
      isAnonymous: true,
      meetupAt: "",
      ttlHours: 6,
      visibility: "public",
      media: null,
      mediaAsset: null,
      publishAt: null,
    },
  };
  const publishAt = at(DAY);

  assert.deepEqual(await publishSpot(options), { id: "spot" });
  assert.deepEqual(await scheduleSpot({ ...options, publishAt }), { id: "planned" });

  assert.deepEqual(sent.map(([route]) => route), ["create", "schedule"]);
  const [now, later] = sent.map(([, form]) => form);
  assert.equal(now.has("publish_at"), false);
  assert.equal(later.get("publish_at"), publishAt);
  for (const form of [now, later]) {
    assert.equal(form.get("caption"), "Kawa o ósmej");
    assert.equal(form.get("latitude"), "51.1");
    assert.equal(form.get("longitude"), "17.06");
    assert.equal(form.get("ttl_hours"), "6");
    assert.equal(form.get("is_anonymous"), "true");
  }
});

test("a planned draft goes to the scheduled route with its publish time", () => {
  const publish = source("src/features/spots/publishSpot.ts");
  const hook = source("src/features/map/composer/usePublishSpot.ts");

  assert.match(publish, /form\.append\("publish_at", publishAt\)/);
  assert.match(publish, /api\.spots\.schedule\(form, \{/);
  // The demo keeps posts on the device, so it never plans one.
  assert.match(hook, /const publishAt = demo \? null : draft\.publishAt;/);
  assert.match(hook, /field: "publishAt"/);
  assert.match(hook, /track\("spot_scheduled"/);
});

test("both composers offer planning only for a new post of a signed-in person", () => {
  const composer = source("webapp/src/features/spots/ComposerSheet.tsx");
  const panels = source("webapp/src/features/spots/ComposerOptionPanels.tsx");
  const chips = source("src/features/spots/composerChips.ts");
  const app = source("src/features/map/view/ComposerSheet.tsx");
  assert.match(app, /const canSchedule = !editingSpot && !ctx\.demo;/);
  const appPanels = source("src/features/spots/ComposerOptionPanels.tsx");
  assert.match(appPanels, /const publishAt = canSchedule \? ctx\.publishAt : null;/);
  assert.match(appPanels, /composerOption === "schedule" && publishTime !== null/);
  const profile = source("webapp/src/features/profile/ProfileContent.tsx");

  assert.match(composer, /const canSchedule = !editingSpot && !ctx\.demo;/);
  assert.match(panels, /const publishAt = canSchedule \? ctx\.publishAt : null;/);
  assert.match(panels, /composerOption === "schedule" && publishTime !== null/);
  assert.match(source("src/features/spots/composerChipMenus.ts"), /const publishAt = canSchedule \? ctx\.publishAt : null;/);
  assert.match(chips, /if \(canSchedule\) \{\s*chips\.push\(\{\s*key: "later"/);
  // The browser's own date picker does not follow the theme.
  assert.doesNotMatch(panels, /datetime-local/);
  assert.match(profile, /ctx\.displayedProfile\.mine && accountActionsVisible && !ctx\.demo/);
});
