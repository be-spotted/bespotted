import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { copySource } from "./support/copySource.mjs";

const source = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Google login goes through Clerk's browser SSO and Clerk keeps one client in JS", () => {
  const login = source("src/features/auth/useGoogleSignInFlow.ts");
  const prompt = source("src/features/auth/SignInPrompt.tsx");
  const config = source("src/lib/config.ts");
  const root = source("src/app/AppRoot.tsx");
  assert.doesNotMatch(login, /@clerk\/expo\/google|startGoogleAuthenticationFlow/);
  assert.match(login, /startSSOFlow/);
  assert.match(login, /redirectUrl: AUTH_REDIRECT_URL/);
  assert.match(root, /__experimental_disableNativeClientSync/);
  assert.match(config, /Constants\.expoConfig\?\.scheme/);
  assert.match(config, /Constants\.expoConfig\?\.android\?\.package/);
  assert.match(config, /scheme: AUTH_SCHEME/);
  assert.match(source("app.config.ts"), /scheme: \[performanceBuild \? "bespotted-load-test" : "bespotted", appId\]/);
  assert.doesNotMatch(
    config,
    /makeRedirectUri\(\{\s*scheme: ["']bespotted["']/,
  );
  assert.match(login, /auth_google_browser_started/);
  assert.match(login, /await setActive\(\{ session: createdSessionId \}\)/);
  assert.match(login, /onSignedIn\?\.\(\)/);
  assert.match(prompt, /useGoogleSignInFlow\(\{ language, onSignedIn: onClose \}\)/);
});

test("the Android app signs in with Google only", () => {
  assert.throws(() => source("src/features/auth/AppleSignInButton.tsx"));
  assert.throws(() => source("src/features/auth/GoogleLogin.tsx"));
  for (const path of [
    "src/features/auth/AuthGate.tsx",
    "src/features/auth/SignInPrompt.tsx",
    "src/features/auth/useGoogleSignInFlow.ts",
  ]) {
    assert.doesNotMatch(source(path), /@clerk\/expo\/apple|expo-apple-authentication/);
  }
});

test("opening the login modal does not also show the signed-out snackbar", () => {
  const session = source("src/features/map/session/useMapSession.ts");
  const screen = source("src/features/map/screen/useMapScreenAccount.ts");
  assert.match(session, /if \(onRequireAuth\) onRequireAuth\(reason\)/);
  assert.match(session, /else setSnack\(signInRequiredMessage\)/);
  assert.match(screen, /signInRequiredMessage: t\.signInRequired/);
});

test("a Clerk load timeout retries auth instead of leaving a dead login button", () => {
  const app = source("src/app/AppRoot.tsx");
  const gate = source("src/features/auth/AuthGate.tsx");

  assert.match(app, /key=\{clerkProviderKey\}/);
  assert.match(app, /setClerkProviderKey\(\(current\) => current \+ 1\)/);
  assert.match(app, /openAuthWhenReady=\{openAuthWhenReady\}/);
  assert.match(gate, /after_load_timeout: true/);
  assert.match(gate, /onRetryAuth\(\)/);
  assert.match(gate, /if \(!isSignedIn\) openPrompt\(null\)/);
  assert.doesNotMatch(gate, /return <MapScreen guest \/>/);
});

test("a guest's settings hide the account-only rows", () => {
  const privacy = source("src/features/map/view/SettingsPrivacyPage.tsx");
  const main = source("src/features/map/view/SettingsMainPage.tsx");
  // No account row and no sign-in button: the account menu has both.
  assert.doesNotMatch(main, /SettingsAccountRow|requireAuth/);
  assert.match(privacy, /!ctx\.readOnlyGuest \? \(\s*<SettingsLinkRow\s+title=\{t\.exportData\}/);
  assert.match(privacy, /!ctx\.readOnlyGuest \? <DeleteAccountRow/);
  assert.doesNotMatch(main, /t\.logout/, "the app signs out from the account menu");
});

test("profile owns editing while settings keep account preferences only", () => {
  const profile = source("src/features/map/view/ProfileSheet.tsx");
  const panels = source("src/features/profile/useProfilePanels.ts");
  const settings = source("src/features/map/view/SettingsMainPage.tsx");
  const portal = source("src/features/map/view/PortalHost.tsx") + source("src/features/map/slots/ProfileSlot.tsx");
  // Notifications, messages, Saved and Settings live in the account menu, not on the profile.
  assert.doesNotMatch(profile, /ProfileAccountMenu|openSavedSpots|openSettings/);
  assert.match(profile, /openProfileEditor/);
  assert.match(panels, /setProfileEditorOpen\(true\)/);
  assert.doesNotMatch(
    settings,
    /SettingsAccountRow|SettingsConnectionSection|profileDisplayName|profileBio/,
  );
  assert.match(portal, /EditProfileSheet/);
});

test("saved posts open a panel without changing the main feed destination", () => {
  const panels = source("src/features/profile/useProfilePanels.ts");
  const portal = source("src/features/map/view/PortalHost.tsx") + source("src/features/map/slots/ProfileSlot.tsx");
  assert.match(panels, /setSavedSpotsOpen\(true\)/);
  assert.match(panels, /setProfileOpen\(false\);\s*setSavedSpotsOpen\(true\)/);
  assert.match(panels, /spots\.list\(\{ savedOnly: true, sort: "saved", limit: 100 \}\)/);
  assert.doesNotMatch(panels, /setActiveHubId|snapFeedSheet/);
  assert.match(portal, /SavedSpotsSheet/);
});

test("profile editor is a layer over the profile in the shared portal", () => {
  const editor = source("src/features/profile/EditProfileSheet.tsx");
  const saved = source("src/features/profile/SavedSpotsSheet.tsx");
  const panels = source("src/features/profile/useProfilePanels.ts");
  const saveController = source("src/features/map/feed/useSpotReactions.ts");

  assert.match(editor, /if \(!ctx\.profileEditorOpen\) return null/);
  assert.match(editor, /<Sheet label=\{t\.editProfile\} modal>/);
  assert.match(editor, /nav=\{\{ kind: "close", language: ctx\.language, disabled: savingProfile, onPress: ctx\.closeProfileEditor \}\}/);
  assert.match(source("src/features/map/slots/ProfileSlot.tsx"), /<ProfileSheet ctx=\{ctx\} \/>\s*<EditProfileSheet ctx=\{ctx\} \/>/);
  assert.match(saved, /<Sheet label=\{t\.savedSpots\}>/);
  assert.match(panels, /closeProfileEditor/);
  assert.match(panels, /closeSavedSpots/);
  assert.match(panels, /profileEditorOpen \|\| savedSpotsOpen/);
  assert.match(saveController, /setSavedSpots/);
});

test("profile uses the shared portal above the Android TextureView map", () => {
  const profile = source("src/features/map/view/ProfileSheet.tsx");
  const portal = source("src/features/map/view/PortalHost.tsx") + source("src/features/map/slots/ProfileSlot.tsx");
  const map = source("src/features/map/view/MapLayerSection.tsx");

  assert.match(profile, /const place = profilePlace\(ctx\.profileOpen, leftForPost\);\s*if \(!place\) return null/);
  assert.match(profile, /<Sheet label=\{t\.profile\}>/);
  assert.doesNotMatch(profile, /<Modal/);
  assert.match(portal, /<View pointerEvents="box-none" style=\{StyleSheet.absoluteFill\}>[\s\S]*<ProfileSlot[\s\S]*<ProfileSheet/);
  assert.match(map, /androidView="texture"/);
});

test("own profile is cached per account and never opens with a generic stale fallback", () => {
  const controller = source("src/features/map/profile/useProfileActions.ts");
  const cache = source("src/features/profile/profileCache.ts");
  const preload = source("src/features/profile/useOwnProfileCache.ts");

  assert.match(cache, /PROFILE_CACHE_PREFIX/);
  assert.match(cache, /profile\.id === userId/);
  assert.match(cache, /profile\.mine === true/);
  assert.match(controller, /readCachedOwnProfile\(currentUserId\)/);
  assert.match(controller, /writeCachedOwnProfile\(profile\)/);
  assert.ok(
    controller.indexOf("if (cachedProfile) open(cachedProfile)") <
      controller.indexOf(
        "if (!cachedProfile) open(localProfileFor(currentUserId))",
      ),
  );
  assert.match(
    source("src/features/map/account/useAccountActions.ts"),
    /profileCacheStoreKey\(currentUserId\)/,
  );
  assert.match(controller, /useOwnProfileCache/);
  assert.match(preload, /readCachedOwnProfile\(currentUserId\)/);
  assert.match(preload, /api\.users\.get\(currentUserId\)/);
});

test("analytics consent is asked once before normal use", () => {
  const analytics = source("src/lib/analytics.tsx");
  const portal = source("src/features/map/view/PortalHost.tsx") + source("src/features/map/slots/ProfileSlot.tsx");
  assert.match(analytics, /consentDecided/);
  assert.match(portal, /AnalyticsConsentPrompt/);
});

test("account deletion delegates durable identity cleanup to the backend", () => {
  const controller = source("src/features/map/account/useAccountActions.ts");
  const route = source("backend/src/routes/account.rs");
  const worker = source("backend/src/account_deletion.rs");
  const production = source("backend/src/production.rs");

  assert.match(controller, /identityDeletionPending/);
  assert.match(controller, /identityDeletionRequiredOnDevice/);
  assert.match(controller, /identityDeletionPending === undefined/);
  assert.match(route, /start_account_deletion/);
  assert.match(worker, /account_deletion_requests/);
  assert.match(worker, /spawn_account_deletion_worker/);
  assert.match(production, /Production CLERK_SECRET_KEY/);
});

test("guest mode hides account-only social actions", () => {
  const feed = source("src/features/map/view/FeedSpotItem.tsx");
  const detailMenu = source("src/features/map/postDetail/postDetailMeta.ts");
  const replyRules = source("src/features/map/replies/replyRowRules.ts");
  const replyField = source("src/features/map/replies/ReplyComposer.tsx");
  const profile = source("src/features/map/view/ProfileSheet.tsx");

  // A guest sees a feed row's actions as a member does; a tap asks to sign in.
  assert.doesNotMatch(feed, /!(ctx\.)?readOnlyGuest|readOnlyGuest \?/);
  // A guest keeps every control in place; account actions open the prompt.
  assert.match(detailMenu, /!readOnlyGuest && \(spot\.mine \|\| demo\)/);
  assert.match(replyRules, /!readOnlyGuest && !!currentUserId && reply\.authorId === currentUserId/);
  assert.match(replyField, /onPress=\{\(\) => ctx\.requireAuth\("reply"\)\}/);
  // A profile is public: a guest sees the member's buttons, each asks to sign in.
  assert.doesNotMatch(profile, /requireAuth|guest_profile_content/);
});

test("reply rows show author avatars, open profiles and hide own reactions", () => {
  const row = source("src/features/map/replies/ReplyRow.tsx");
  const rules = source("src/features/map/replies/replyRowRules.ts");
  const backend = source("backend/src/routes/replies.rs");

  assert.match(row, /item\.authorAvatar/);
  assert.match(row, /onOpenProfile\(item\.authorId\)/);
  assert.match(rules, /reply\.authorId === currentUserId/);
  assert.match(backend, /up\.avatar_url AS author_avatar/);
  assert.match(backend, /if author_id == user\.0/);
});

test("spot detail uses the unique backend handle instead of rebuilding one from user id", () => {
  const types = source("src/app/types.ts");
  const detailController = source(
    "src/features/map/feed/feedHeader.ts",
  );
  const listRoute = source("backend/src/spot_cards.rs");
  const createRoute = source("backend/src/spot_cards.rs");

  assert.match(types, /authorHandle\?: string/);
  assert.match(
    detailController,
    /selectedAuthorHandle: selected[\s\S]*selected\.authorHandle[\s\S]*profileHandleFor\(\{/,
  );
  assert.match(listRoute, /AS author_handle/);
  assert.match(createRoute, /author_handle,/);
});

test("search includes profile and unique handle suggestions", () => {
  const search = source("src/features/map/search/useSearchSuggestions.ts");
  const selection = source("src/features/map/search/useSuggestionSelection.ts");
  const backend = source("backend/src/routes/profile_search.rs");

  const profileSearch = source("src/features/map/search/useProfileSearch.ts");
  assert.match(search, /useProfileSearch\(\{/);
  assert.match(
    search,
    /orderSearchSuggestions\(\s*\{\s*profiles: profileSearchSuggestions,\s*hubs: hubResults,\s*topics: topicResults,\s*spots: spotSuggestions,\s*places: placeResults,\s*\}/,
  );
  assert.match(profileSearch, /\.search\(debouncedPhrase, RESULT_LIMIT, \{ guest: readOnlyGuest, signal \}\)/);
  // A guest searches people only where the web opts in (the public route).
  assert.match(profileSearch, /!demo && \(!readOnlyGuest \|\| guestCanSearch\) && phrase\.length/);
  assert.match(profileSearch, /kind: "profile"/);
  assert.match(selection, /suggestion\.kind === "profile"/);
  assert.match(selection, /openProfile\(suggestion\.id\)/);
  assert.match(backend, /up\.handle/);
  assert.match(backend, /FROM blocks/);
});

test("signed-out users load the public feed instead of bundled demo data", () => {
  const gate = source("src/features/auth/AuthGate.tsx");
  const feed = source("src/features/map/feed/feedLoad.ts");
  const replies = source("src/features/spots/useRepliesPagination.ts");
  const profiles = source("src/features/profile/useProfileContent.ts");
  assert.match(gate, /<MapScreen\s+guest\s+onRequireAuth=/);
  assert.doesNotMatch(gate, /<MapScreen\s+demo\s+guest/);
  assert.match(feed, /spots\.list\(params, \{ guest: readOnlyGuest \}\)/);
  assert.match(replies, /\{ guest: readOnlyGuest \}/);
  // The mobile app shows a guest no profile content; the web reads it through
  // the public routes (guestProfiles).
  assert.match(profiles, /if \(readOnlyGuest && !guestProfiles\) \{\s+setProfileSpots\(\[\]\)/);
  assert.match(profiles, /const audience = \{ guest: readOnlyGuest \}/);
});

test("API retries an unauthorized request with a fresh Clerk token", () => {
  const controller = source("src/features/map/session/useMapSession.ts");
  const request = source("src/lib/api/request.ts");
  assert.match(request, /response\.status === 401 && refreshOnUnauthorized/);
  assert.match(request, /try \{\s+jwt = await getToken\(\)/);
  assert.match(request, /catch \{\s+try \{\s+jwt = await getToken\(true\)/);
  assert.match(request, /code: "unauthorized"/);
  assert.match(controller, /getToken: token/);
  assert.match(controller, /refreshOnUnauthorized: !demo/);
  assert.match(controller, /skipCache: true/);
});

test("legal acceptance distinguishes an expired session from network failure", () => {
  const controller = source("src/features/map/legal/useLegalGate.ts");
  assert.match(controller, /error instanceof ApiRequestError/);
  assert.match(controller, /error\.status === 401/);
  assert.match(controller, /error\.status === 403/);
  assert.match(
    controller,
    /isSessionError\(error\) \? t\.legalSessionExpired : t\.legalAcceptFailed/,
  );
});

test("API uses the React Native global fetch instead of shadowing it", () => {
  const controller = [
    "src/features/map/feed/useSpotFeed.ts",
    "src/features/map/feed/useRemoteHubs.ts",
    "src/features/map/location/useMapLocation.ts",
  ].map(source).join("\n");
  const session = source("src/features/map/session/useMapSession.ts");
  const screen = source("src/features/map/screen/useMapScreenAccount.ts");
  const request = source("src/lib/api/request.ts");
  assert.match(session, /baseUrl: apiUrl/);
  assert.match(screen, /apiUrl: API_URL/);
  assert.match(request, /fetchImpl = \(input, init\) => fetch\(input, init\)/);
  assert.doesNotMatch(controller, /const\s*\{[^;]*\bfetch\b[^;]*\}\s*=\s*ctx/s);
});

test("spot cache is scoped to the signed-in account or app mode", () => {
  const map = source("src/features/map/screen/useMapScreenAccount.ts");
  const storage = source("src/features/spots/storage.ts");
  assert.match(map, /auth\?\.userId \?\? currentUserId/);
  assert.match(map, /`user:\$\{cacheUserId\}`/);
  assert.match(map, /readStoredSpotCache\(spotCacheScope\)/);
  assert.match(map, /if \(!shown\.keep\) return;\s*await writeStoredSpotCache\(items\.filter\(\(spot\) => !isMapOnlySpot\(spot\.id\)\), spotCacheScope, shown\.area\)/);
  assert.match(storage, /encodeURIComponent\(scope\)/);
});

test("map actions have localized accessibility labels", () => {
  const controls = source("src/features/map/view/MapFabs.tsx");
  const copy = copySource();
  const newPostControl = controls.slice(
    controls.indexOf("{canAdd &&"),
    controls.lastIndexOf("</Animated.View>"),
  );

  assert.match(controls, /: t\.locateOnMap\}/);
  assert.match(controls, /accessibilityLabel=\{t\.newSpot\}/);
  assert.match(controls, /"crosshairs"/);
  assert.match(controls, /backgroundColor: colors\.canvas, borderColor: colors\.border/);
  assert.match(newPostControl, /<Icon name="plus" size=\{30\}/);
  assert.match(newPostControl, /<ScalePressable/);
  assert.doesNotMatch(controls, /react-native-paper/);
  assert.doesNotMatch(newPostControl, /android_ripple/);
  assert.doesNotMatch(controls, /ctx\.mapFabAnimatedStyle/);
  assert.match(copy, /locateOnMap: "Pokaż moją lokalizację na mapie"/);
  assert.match(copy, /locateOnMap: "Show my location on the map"/);
});
