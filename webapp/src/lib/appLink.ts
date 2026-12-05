export const ANDROID_PACKAGE = "app.bespotted.mobile";
export const APP_LINK_SCHEME = "bespotted";

// Off until the app is public in Google Play: the install fallback has no page
// yet. Testers with the app installed still get verified App Links.
export const OPEN_IN_APP_ENABLED = false;

// Closed test: joining takes two steps, sending a Gmail address and then the
// Play opt-in, and only this website section explains both.
export const installPageFor = (language: string) =>
  language === "pl"
    ? "https://be-spotted.org/#android"
    : "https://be-spotted.org/en/#android";

// Android WebViews mark themselves with "; wv)" and may not handle intent://,
// which would show an error page instead of opening the app.
export const isAndroidBrowser = (userAgent: string) =>
  /android/i.test(userAgent) && !/; wv\)/.test(userAgent);

// `bespotted://spots/<id>` is handled by every installed build.
export const androidIntentUrlFor = (spotId: string, language: string) =>
  `intent://spots/${encodeURIComponent(spotId)}#Intent;scheme=${APP_LINK_SCHEME};` +
  `package=${ANDROID_PACKAGE};` +
  `S.browser_fallback_url=${encodeURIComponent(installPageFor(language))};end`;
