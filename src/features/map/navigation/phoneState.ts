import { NEARBY_HUB_ID } from "../../../lib/configConstants";
import { topicFromHubId } from "../../../lib/text";

import type { FeedLevel } from "../feed/sheetStops";

export type MapCamera = { center: [number, number]; zoom: number; bearing: number; pitch: number };

// Below 900px the feed has two states: the map with one row of cards
// ("peek") and the list over the whole screen ("full"). A topic list (a #tag)
// takes the place of the feed in either of them.
export type PhoneFeed = { wide: boolean; feedSheetLevel: FeedLevel; activeHubId: string };

// The topic list as a back stack layer; wide screens keep it out.
export const phoneTopicLayer = ({ wide, activeHubId }: Pick<PhoneFeed, "wide" | "activeHubId">) =>
  wide ? null : topicFromHubId(activeHubId);

// What back closes once no panel is left: the topic list first, then the list
// state. The map state with the feed is the root, where back leaves the app.
export type PhoneRootBack = "topic" | "list" | null;

export function phoneRootBack(feed: PhoneFeed): PhoneRootBack {
  if (phoneTopicLayer(feed)) return "topic";
  if (!feed.wide && feed.feedSheetLevel === "full") return "list";
  return null;
}

// Back has something of ours to close, so the browser entry stays armed.
export const phoneFeedOpen = (feed: PhoneFeed) => phoneRootBack(feed) !== null;

// "Show on map" keeps the current list when it holds the post. A post it does
// not hold needs the feed to follow the map to the post, and in Okolica: the
// other feeds (Wydarzenia, Obserwowani, a topic) may never list it.
export type ShowOnMapPlan = { followMap: boolean; switchToNearby: boolean };

export function showOnMapPlan(
  listed: readonly { id: string }[],
  spotId: string,
  feed: { activeHubId: string; feedFollowingOnly: boolean },
): ShowOnMapPlan {
  if (listed.some((item) => item.id === spotId)) return { followMap: false, switchToNearby: false };
  const nearby = feed.activeHubId === NEARBY_HUB_ID && !feed.feedFollowingOnly;
  return { followMap: true, switchToNearby: !nearby };
}

// Closing a topic list returns to the feed it replaced, not always Okolica.
export type FeedChoice = { hubId: string; followingOnly: boolean };

export const feedBeforeTopic = (current: FeedChoice, remembered: FeedChoice | null): FeedChoice | null =>
  topicFromHubId(current.hubId) ? remembered : current;

// A map group (a hub or a group square) lists its posts in the full list. On a
// phone one opened from the map state raises the list, and every way out of it
// lowers the list again; the card row then brings back the map state (rowReturn).
export type GroupOpening = { raisesList: boolean };

export const groupOpening = (feed: Pick<PhoneFeed, "wide" | "feedSheetLevel">): GroupOpening => ({
  raisesList: !feed.wide && feed.feedSheetLevel === "peek",
});

// What the card row remembers of the map state when it goes away: under the
// list, a group, a post or a sheet.
export type RowMemory = {
  feed: string;
  cardId: string | null;
  cardAt: [number, number] | null;
  camera: MapCamera | null;
  placeToken: number;
};

type Located = { id: string; longitude: number; latitude: number };

const nearestTo = (spots: readonly Located[], [longitude, latitude]: [number, number]) => {
  const scale = Math.cos((latitude * Math.PI) / 180);
  let best: Located | null = null;
  let bestDistance = Infinity;
  for (const spot of spots) {
    const distance = Math.hypot((spot.longitude - longitude) * scale, spot.latitude - latitude);
    if (distance < bestDistance) {
      best = spot;
      bestDistance = distance;
    }
  }
  return best;
};

export type RowReturn = { cardId: string | null; camera: MapCamera | null };

// Coming back to the map state puts back exactly what the row left: the same
// card and the same camera. A post that is gone gives way to the card nearest
// to it, under the same camera. Another feed, or a place picked on purpose in
// between (mapPlaceToken), wins: nothing is put back.
export function rowReturn(
  memory: RowMemory,
  now: { feed: string; placeToken: number; spots: readonly Located[] },
): RowReturn | null {
  if (memory.feed !== now.feed || memory.placeToken !== now.placeToken) return null;
  if (!memory.cardId && !memory.camera) return null;
  const kept = memory.cardId && now.spots.some((spot) => spot.id === memory.cardId) ? memory.cardId : null;
  const cardId = kept ?? (memory.cardAt ? (nearestTo(now.spots, memory.cardAt)?.id ?? null) : null);
  return { cardId, camera: memory.camera };
}
