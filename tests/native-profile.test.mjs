import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const FILES = [
  "src/features/map/view/ProfileSheet.tsx",
  "src/features/profile/ProfileHeader.tsx",
  "src/features/profile/ProfileContent.tsx",
  "src/features/profile/ProfilePeople.tsx",
  "src/features/profile/PersonRow.tsx",
  "src/features/profile/FollowButton.tsx",
  "src/features/profile/ScheduledSpotsSection.tsx",
];

test("the profile is built from src/ui, without Paper", () => {
  for (const file of FILES) assert.doesNotMatch(read(file), /react-native-paper/, file);
  const sheet = read("src/features/map/view/ProfileSheet.tsx");
  assert.match(sheet, /<Sheet label=\{t\.profile\}>/);
  assert.match(sheet, /<SheetHeader[\s\S]*postCountLabel\(profile\.spotsCount, language\)/);
  assert.match(sheet, /<Tabs tabs=\{tabs\}/);
  assert.match(read("src/features/profile/PersonRow.tsx"), /<ListRow/);
});

test("report and block wait in the header's more menu, only on someone else's profile", () => {
  const sheet = read("src/features/map/view/ProfileSheet.tsx");
  assert.match(sheet, /const moreItems: MenuItem\[\] = profile\.mine\s*\? \[\]/);
  assert.match(sheet, /ctx\.askProfileReport\(profile\)/);
  assert.match(sheet, /tone: profile\.isBlocked \? undefined : "danger"/);
  assert.match(sheet, /<MoreMenuButton/);
});

test("posts are the feed's rows, the first load is a skeleton", () => {
  const content = read("src/features/profile/ProfileContent.tsx");
  assert.match(content, /<FeedSpotItem /);
  assert.match(content, /props\.loading && !props\.hasRows\) return <PostSkeleton/);
  assert.match(content, /copy\.noProfilePosts/);
  assert.match(content, /<ScheduledSpotsSection/);
});

test("the cover keeps its 3:1 box and the quiet wash, and pictures open in the photo viewer", () => {
  const header = read("src/features/profile/ProfileHeader.tsx");
  assert.match(header, /COVER_ASPECT = 3/);
  assert.match(header, /WASH_OPACITY = 0\.14/);
  assert.match(header, /onOpenPhoto\(\{ uri: avatarFull/);
  assert.match(header, /onOpenPhoto\(\{ uri: coverFull/);
  const sheet = read("src/features/map/view/ProfileSheet.tsx");
  assert.match(sheet, /onOpenPhoto=\{openPhoto\}/);
  assert.match(sheet, /<PhotoViewer photo=\{viewer\.photo\} onClose=\{viewer\.close\} \/>/);
});

test("the follow button is filled only while you do not follow, quiet in rows", () => {
  const button = read("src/features/profile/FollowButton.tsx");
  assert.match(button, /const filled = !quiet && !person\.isFollowing/);
  assert.match(read("src/features/profile/ProfilePeople.tsx"), /<FollowButton quiet/);
});
