// An account's first minutes, in the app's demo mode (a build without a Clerk
// key): posts and replies are kept in the browser, so no backend is needed.
// Real sign-in and the server's answers are not part of this.
import { demoRoutes } from "./standIns.mjs";

const ACCEPT_RULES = "Akceptuję zasady";
const LEGAL_REQUIRED = "Zaakceptuj regulamin i zasady prywatności, aby kontynuować.";
const CONSENT_TITLE = "Zezwolić na analitykę?";
const PUBLISH = "Opublikuj";
const NEEDS_MEDIA = "Wydarzenie wymaga zdjęcia lub filmu.";
const CAPTION_FIELD = 'textarea[aria-label="Opis"]';
const REPLY_FIELD = 'textarea[aria-label="Napisz odpowiedź"]';
const PLAIN_POST = "Wpis testowy bez terminu";
const EVENT_POST = "Wydarzenie testowe bez zdjęcia";
const REPLY = "Odpowiedź testowa";

const COMPOSER = { what: "the post text field", expression: `document.querySelector(${JSON.stringify(CAPTION_FIELD)}) !== null` };
const REPLY_OPEN = `document.querySelector(${JSON.stringify(REPLY_FIELD)}) !== null`;
const IN_VIEW_CARD = `document.querySelector(".feed-card.in-view")?.innerText.includes(${JSON.stringify(PLAIN_POST)}) === true`;
const enabled = (label) =>
  `[...document.querySelectorAll("button")].some((b) => b.innerText.trim() === ${JSON.stringify(label)} && !b.disabled)`;

export const demoScenario = {
  name: "account in demo mode",
  build: "demo",
  path: "/",
  routes: demoRoutes,
  async run(page, step) {
    await step("the rules step shows and waits for the age switch", async () => {
      await page.waitForText(ACCEPT_RULES);
      await page.waitForText("Mam ukończone 16 lat");
      if (!(await page.control(ACCEPT_RULES))?.disabled) await page.fail("The rules can be accepted without confirming the age");
    });
    await step("the rules are accepted", async () => {
      await page.tap("text=Mam ukończone 16 lat", { what: "the accept button to unlock", expression: enabled(ACCEPT_RULES) });
      await page.tap(`text=${ACCEPT_RULES}`, { what: "the rules step to close", expression: page.textGone(ACCEPT_RULES) });
    });
    await step("the analytics choice comes after the rules and can be refused", async () => {
      await page.waitForText(CONSENT_TITLE);
      await page.tap("text=Bez analityki", { what: "the consent card to close", expression: page.textGone(CONSENT_TITLE) });
    });
    await step("the composer opens", () => page.tap("text=Nowy wpis", COMPOSER));
    await step("a post without a time publishes", async () => {
      await page.type(CAPTION_FIELD, PLAIN_POST);
      await page.tap(`text=${PUBLISH}`, { what: "the composer to close", expression: `!(${COMPOSER.expression})` });
      await page.waitForText(PLAIN_POST);
    });
    // The landing itself is motion on the map: tests/web-pin-landing.test.mjs holds it.
    await step("the new post stays on the map with its card in view, not opened", async () => {
      await page.waitFor("the new post's card in view", IN_VIEW_CARD);
      if (await page.evaluate(REPLY_OPEN)) await page.fail("Publishing opened the post over the map");
    });
    await step("the post opens from its card", () =>
      page.tap(".feed-card.in-view .feed-card-open", { what: "the open post", expression: REPLY_OPEN }),
    );
    await step("a reply can be sent", async () => {
      await page.type(REPLY_FIELD, REPLY);
      await page.tap("button[type=submit]", { what: 'the "no replies yet" line to leave', expression: page.textGone("Brak odpowiedzi.") });
      await page.waitForText(REPLY);
    });
    await step("a post with a time and no photo is refused", async () => {
      await page.tap("text=Wstecz", { what: "the post to close", expression: `!(${REPLY_OPEN})` });
      await page.tap("text=Nowy wpis", COMPOSER);
      await page.type(CAPTION_FIELD, EVENT_POST);
      // The Event chip opens its menu; a quick time there turns the event on.
      await page.tap("text=Wydarzenie, wyłączone", { what: "the event menu", expression: `document.querySelector('[role="menu"]') !== null` });
      await page.tap("text=Jutro 18:00", { what: "the photo message", expression: page.textShown(NEEDS_MEDIA) });
      if (!(await page.control(PUBLISH))?.disabled) await page.fail("Publish is enabled for an event without a photo");
      await page.tap(`text=${PUBLISH}`);
      await page.staysWithText(NEEDS_MEDIA);
      if (!(await page.evaluate(COMPOSER.expression))) await page.fail("The composer closed: the event without a photo was published");
    });
    // A phone low on memory can drop the tab while the camera is open. With
    // no server to confirm the rules, demo asks for them again first.
    await step("the draft comes back after a reload", async () => {
      await page.reload();
      await page.tap("text=Nowy wpis", { what: "the rules step", expression: page.textShown(ACCEPT_RULES) });
      await page.tap("text=Mam ukończone 16 lat", { what: "the accept button to unlock", expression: enabled(ACCEPT_RULES) });
      await page.tap(`text=${ACCEPT_RULES}`, {
        what: "the composer with the kept text",
        expression: `document.querySelector(${JSON.stringify(CAPTION_FIELD)})?.value === ${JSON.stringify(EVENT_POST)}`,
      });
      await page.waitForText(NEEDS_MEDIA);
      await page.waitFor("the note asking for the rules to leave", page.textGone(LEGAL_REQUIRED));
    });
  },
};
