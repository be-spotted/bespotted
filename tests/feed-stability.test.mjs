import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("feed filters preserve the current bottom-sheet snap level", () => {
  const controller = source("src/features/map/feed/useFeedNavigation.ts");
  const filterHandlers = controller.slice(
    controller.indexOf("const openHub"),
    controller.indexOf("const openTopicHub"),
  );

  assert.doesNotMatch(filterHandlers, /snapFeedSheet/);
  assert.match(filterHandlers, /setFeedFollowingOnly\(followingOnly\)/);
  assert.match(filterHandlers, /if \(source === "topic"\) setFeedFollowingOnly\(false\)/);
  assert.doesNotMatch(filterHandlers, /if \(followingOnly\) setActiveHubId/);
});

test("the feed header stays tappable while the sheet is open", () => {
  const feed = source("src/features/map/view/FeedSection.tsx");

  assert.match(feed, /disabled=\{!mapState\}\s+onPress=\{\(\) => ctx\.snapFeedSheet\("full"\)\}/);
  assert.match(feed, /onPress=\{\(\) => ctx\.snapFeedSheet\("peek"\)\}/);
  assert.doesNotMatch(feed, /selectFeedAudience/, "Following lives in the chips, not a second switch");
});

test("location and camera denial messages follow the selected language", () => {
  const location = source("src/features/map/location/locationCopy.ts");
  const composer = source("src/features/map/mapCopy.ts");

  assert.match(location, /Turn on location services in your device settings/);
  assert.match(location, /Allow location access to show your neighborhood/);
  assert.match(composer, /Allow camera access to add a photo to the post/);
});

test("map search and post placement preserve the real device location", () => {
  const location = source("src/features/map/useShowPlaceOnMap.ts");
  const composer = source("src/features/map/composer/useComposerFlow.ts");
  const placeSuggestion = location.slice(location.indexOf("const applyPlaceSuggestion"));
  const startPlacing = composer.slice(
    composer.indexOf("const startPlacing"),
    composer.indexOf("const continueToComposer"),
  );

  const provider = source("src/features/map/location/locationProvider.ts");

  assert.match(provider, /maxAge: maxAgeMs/);
  assert.match(provider, /requiredAccuracy,/);
  assert.match(provider, /getCurrentPositionAsync/);
  assert.match(placeSuggestion, /setCenter\(suggestion\.coordinate\)/);
  assert.doesNotMatch(placeSuggestion, /setUserPosition\(suggestion\.coordinate\)/);
  // The middle of the map, or a place held on it: never the device location.
  assert.match(startPlacing, /const next = place \?\? readMapCenter\(center\)/);
  assert.doesNotMatch(startPlacing, /const next = userPosition \?\? center/);
});

test("spot detail accessibility actions follow the selected language", () => {
  const header = source("src/features/map/postDetail/PostDetailHeader.tsx");
  const actions = source("src/features/map/postDetail/PostDetailActions.tsx");

  assert.match(header, /nav=\{\{ kind: "back", language, onPress: onBack \}\}/);
  assert.match(actions, /label=\{SHARE_COPY\[language\]\.share\}/);
});

test("the feed names are compact text tabs in the sheet, not chips in the list", () => {
  const section = source("src/features/map/view/FeedSection.tsx");
  const switcher = source("src/features/map/view/FeedSwitcher.tsx");
  const feed = source("src/features/map/view/FeedList.tsx");

  assert.match(section, /feedChips\(ctx\.primaryFeedHubs, ctx\)/);
  assert.match(switcher, /<Tabs\s+fit\s+compact/);
  assert.doesNotMatch(feed, /ListHeaderComponent/);
});

test("nearby hub count matches the posts loaded into the nearby feed", () => {
  const hubs = source("src/features/map/feed/feedHubs.ts");

  assert.match(hubs, /id: NEARBY_HUB_ID,[\s\S]*?postsCount: spots\.length,/);
});

test("feed ends with a real Android-safe scroll spacer", () => {
  const feed = source("src/features/map/view/FeedList.tsx");

  assert.match(feed, /ListFooterComponent=\{listFooter\}/);
  // The last row and the end note scroll clear of "Mapa", "+" and the safe area.
  assert.match(feed, /FEED_LIST_END_ROOM = 120/);
  assert.match(feed, /paddingBottom: FEED_LIST_END_ROOM \+ bottomUiInset/);
});

test("the sheet follows a drag by transform and commits only on release", () => {
  const controller = source("src/features/map/feed/useFeedSheet.ts");
  const section = source("src/features/map/view/FeedSection.tsx");
  const update = controller.slice(controller.indexOf(".onUpdate("), controller.indexOf(".onEnd("));

  assert.doesNotMatch(update, /runOnJS|setFeedSheetLevel/);
  assert.match(controller, /runOnJS\(commitLevel\)\(level\)/);
  assert.match(section, /transform: \[\{ translateY: feedStops\.full - feedShown\.value \}\]/);
  assert.doesNotMatch(section, /height: feedShown\.value/);
});

test("audience requests use memory cache and ignore stale responses", () => {
  const apiController = source("src/features/map/session/useMapSession.ts");
  const controller = source("src/features/map/feed/feedLoad.ts") + source("src/features/map/feed/feedQueryKey.ts");
  const nativeFeed = source("src/features/map/feed/useSpotFeed.ts");
  const feed = source("src/features/map/view/FeedList.tsx");

  assert.match(apiController, /getTokenRef = useRef\(getToken\)/);
  assert.match(apiController, /getTokenRef\.current\?\./);
  assert.match(controller, /const queryCache = new Map<string, Spot\[\]>\(\)/);
  assert.match(controller, /let request = 0;/);
  assert.match(controller, /if \(requestId !== request\) return/);
  assert.match(controller, /showLoading \|\| \(!hasMemoryCache && !spotsRef\.current\.length && !displayedKey\)/);
  assert.match(controller, /readOnlyGuest \? "guest" : \(currentUserId \?\? "member"\)/);
  assert.doesNotMatch(feed, /RefreshControl/);
  assert.match(nativeFeed, /loadSpots\(false, true\)/);
});

test("feed pagination has a scroll fallback and rejects duplicate loads", () => {
  const controller = source("src/features/map/feed/feedLoad.ts");
  const feed = source("src/features/map/view/FeedList.tsx");
  const storage = source("src/features/spots/storage.ts");

  assert.match(controller, /let paginating = false;/);
  assert.match(controller, /if \(append && paginating\) return/);
  assert.match(controller, /if \(append\) paginating = false/);
  assert.match(controller, /Object\.assign\(params, pageCursor\)/);
  assert.match(controller, /pageCursor = nextPageCursor;/);
  assert.doesNotMatch(controller, /params\.offset/);
  const request = source("src/lib/api/request.ts");
  assert.match(controller, /api\.spots\.list\(params, \{ guest: readOnlyGuest \}\)/);
  assert.match(request, /serialized = search\.toString\(\)/);
  assert.doesNotMatch(request, /search\.size/);
  assert.match(feed, /onScroll=\{onScroll\}/);
  assert.match(feed, /remaining <= nativeEvent\.layoutMeasurement\.height \* 0\.5/);
  assert.match(feed, /scrollEventThrottle=\{250\}/);
  assert.match(storage, /const normalizeSpotCache = \(items: Spot\[\]\) =>\s*normalizeSpotList\(items\)\.slice\(0, SPOTS_CACHE_LIMIT\)/);
  const inMemoryNormalizer = storage.slice(
    storage.indexOf("export const normalizeSpotList"),
    storage.indexOf("const normalizeSpotCache"),
  );
  assert.doesNotMatch(inMemoryNormalizer, /SPOTS_CACHE_LIMIT/);
});

test("profile handle saves above the keyboard and exposes API conflicts", () => {
  const editor = source("src/features/profile/EditProfileSheet.tsx");

  assert.match(editor, /<ImeKeyboardAvoidingView behavior="height"/);
  assert.match(editor, /onBlur=\{\(\) => ctx\.setProfileHandle\(sanitizeProfileHandleInput\(ctx\.profileHandle\)\)\}/);
  assert.match(editor, /<\/ScrollView>\s*<View[\s\S]*saveError \?[\s\S]*label=\{t\.saveProfile\}/);
  assert.match(editor, /setSaveError\(error \?\? ""\)/);
  assert.match(source("src/features/map/profile/useProfileActions.ts"), /api\.users\.updateMe\(draft\.update\)/);
  assert.match(source("src/features/map/profile/useProfileActions.ts"), /return userErrorMessage\(error, copy\.profileSaveFailed, language\)/);
});

test("comments expose the same conventional like affordance as posts", () => {
  const reply = source("src/features/map/replies/ReplyRow.tsx");
  const replies = source("src/features/map/replies/InlineRepliesSection.tsx");
  const like = source("src/features/spots/actions/LikeButton.tsx");
  const feed = source("src/features/map/view/FeedSpotItem.tsx");
  const server = source("backend/src/server.rs");

  assert.match(like, /liked \? "heart" : "heart-outline"/);
  assert.match(reply, /<LikeButton[\s\S]*?onToggle=\{onLike\}/);
  assert.match(replies, /toggleReplyLike\(item\)/);
  assert.match(feed, /<LikeButton[\s\S]*?liked=\{!!item\.liked\}/);
  assert.match(server, /"\/api\/replies\/\{id\}\/like", post\(toggle_reply_like\)/);
});

test("shared map hooks write the spot cache through the account-scoped writer", () => {
  for (const path of [
    "src/features/map/composer/usePublishSpot.ts",
    "src/features/map/composer/useSpotRemoval.ts",
    "src/features/map/replies/useReplies.ts",
    "src/features/map/feed/useSpotReactions.ts",
  ]) {
    const hook = source(path);
    assert.match(hook, /writeSpotCache: \(spots: Spot\[\]\) => Promise<void>;/, path);
    assert.doesNotMatch(hook, /import \{[^}]*\bwriteSpotCache\b[^}]*\} from/, path);
  }
});

test("opening a post or the composer covers the feed instead of unmounting it", () => {
  const feed = source("src/features/map/view/FeedSection.tsx");
  assert.doesNotMatch(feed, /return null;/);
  assert.match(source("src/features/map/view/MapScreenView.tsx"), /frozen: postOpen \|\| ctx\.placing/);
  assert.match(feed, /const covered = ctx\.fullScreenOpen;/);
  assert.match(feed, /pointerEvents=\{covered \? "none" : "box-none"\}/);
  assert.match(feed, /importantForAccessibility=\{covered \? "no-hide-descendants" : "auto"\}/);
  assert.match(source("src/features/map/view/FeedSpotItem.tsx"), /paused=\{spotMediaFor\(item\)\?\.kind === "video" && ctx\.fullScreenOpen\}/);
});
