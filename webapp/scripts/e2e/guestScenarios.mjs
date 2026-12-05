// What a person without an account meets: the first screen, the sign-in link
// from an escaped in-app browser, Messenger's own browser, a dead shared link.
import { FEED_POST, guestRoutes, MISSING_SPOT_ID } from "./standIns.mjs";

const CONSENT_TITLE = "Zezwolić na analitykę?";
const GOOGLE_BUTTON = "Zaloguj się przez Google";
const SIGN_IN_ARRIVAL = "/?src=x&signin=1";

const MESSENGER_IOS =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F90 [FBAN/MessengerLiteForiOS;FBAV/465.0.0;FBDV/iPhone14,5;FBSV/17.5]";
const MESSENGER_ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/465.0.0.0;]";

const bootSplashGone = `(() => { const splash = document.getElementById("boot-splash"); return !splash || splash.hidden; })()`;
const mapDrawn = `[...document.querySelectorAll("canvas")].some((canvas) => {
  const r = canvas.getBoundingClientRect();
  return r.width >= 300 && r.height >= 300;
})`;

// The link must carry the visitor's source and the sign-in marker, so the
// page opened in the real browser shows the prompt and keeps the campaign.
async function expectEscapeAddress(page, what, address) {
  let params;
  try {
    params = new URL(address).searchParams;
  } catch {
    await page.fail(`${what} is not an address: ${address}`);
  }
  if (params.get("src") !== "x" || params.get("signin") !== "1") {
    await page.fail(`${what} lost src=x or signin=1: ${address}`);
  }
}

async function escapeLink(page, label, scheme) {
  await page.waitForText(label);
  const link = await page.control(label);
  if (!link?.href?.startsWith(scheme)) await page.fail(`"${label}" should be a ${scheme} link, got: ${link?.href}`);
  if (await page.hasText(GOOGLE_BUTTON)) await page.fail("The Google button shows inside an in-app browser, where Google refuses sign-in");
  return link.href;
}

export const guestScenarios = [
  {
    name: "guest arrival",
    build: "guest",
    path: "/",
    routes: guestRoutes,
    async run(page, step) {
      await step("the app shell paints", async () => {
        await page.waitFor("the boot splash to hide", bootSplashGone);
        await page.waitForText("Okolica");
        await page.waitFor("the account button", `document.querySelector('button[aria-label="Konto i ustawienia"]') !== null`);
      });
      await step("the feed shows a post", () => page.waitForText(FEED_POST));
      await step("the map is drawn", async () => {
        await page.waitFor("a map canvas", mapDrawn);
        await page.staysWithoutText("Mapa bazowa jest chwilowo niedostępna");
      });
      await step("no analytics consent card for a guest", () => page.staysWithoutText(CONSENT_TITLE));
    },
  },
  {
    name: "sign-in link (?src=x&signin=1)",
    build: "guest",
    path: SIGN_IN_ARRIVAL,
    routes: guestRoutes,
    async run(page, step) {
      await step("the sign-in prompt opens by itself", () => page.waitForText(GOOGLE_BUTTON));
      await step("the marker leaves the address", () =>
        page.waitFor("an address without signin=1", `!new URL(location.href).searchParams.has("signin")`),
      );
      await step("a reload does not reopen the prompt", async () => {
        await page.reload();
        await page.waitForText(FEED_POST);
        await page.staysWithoutText(GOOGLE_BUTTON);
      });
    },
  },
  {
    name: "Messenger on iOS",
    build: "guest",
    path: SIGN_IN_ARRIVAL,
    userAgent: MESSENGER_IOS,
    routes: guestRoutes,
    async run(page, step) {
      await step("the prompt offers a Safari link that keeps src and signin=1", async () => {
        const href = await escapeLink(page, "Otwórz w Safari", "x-safari-http");
        await expectEscapeAddress(page, "The Safari link", href.slice("x-safari-".length));
      });
    },
  },
  {
    name: "Messenger on Android",
    build: "guest",
    path: SIGN_IN_ARRIVAL,
    userAgent: MESSENGER_ANDROID,
    routes: guestRoutes,
    async run(page, step) {
      await step("the prompt offers an intent link that keeps src and signin=1", async () => {
        const href = await escapeLink(page, "Otwórz w przeglądarce", "intent://");
        const [target, intent = ""] = href.split("#Intent;");
        await expectEscapeAddress(page, "The intent link", target.replace("intent://", "https://"));
        const fallback = /S\.browser_fallback_url=([^;]+)/.exec(intent)?.[1];
        await expectEscapeAddress(page, "The intent link's fallback address", decodeURIComponent(fallback ?? ""));
      });
    },
  },
  {
    name: "shared link to a missing post",
    build: "guest",
    path: `/spots/${MISSING_SPOT_ID}`,
    routes: guestRoutes,
    async run(page, step) {
      await step('the page says "Ten wpis nie jest już dostępny."', () => page.waitForText("Ten wpis nie jest już dostępny."));
      await step("the feed is still there", () => page.waitForText(FEED_POST));
    },
  },
];
