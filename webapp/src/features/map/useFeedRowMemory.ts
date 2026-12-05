import { useCallback, useRef, useState } from "react";
import type { RefObject } from "react";

import type { MapCamera } from "@shared/features/map/navigation/phoneState";

// Phone: the map state the row belongs to. The row unmounts under a post, a
// sheet, a group or the list, and coming back shows the same card of the same
// feed under the same camera (controller/phoneState rowReturn).
export type FeedRowMemory = {
  feed: string;
  cardId: string | null;
  // Where that card's pin is, to find the nearest card if the post is gone.
  cardAt: [number, number] | null;
  // The camera when the row went away; null while it is still settling.
  camera: MapCamera | null;
  // mapPlaceToken when the row went away: a newer pick wins over this memory.
  placeToken: number;
  // A tap on a feed name: the row starts over at its first card and the map
  // follows it.
  restart: boolean;
};

export const emptyRowMemory = (feed: string, restart = false): FeedRowMemory => ({
  feed,
  cardId: null,
  cardAt: null,
  camera: null,
  placeToken: -1,
  restart,
});

export type FeedRow = {
  // The row's key: a new feed or a restart mounts a fresh row.
  key: string;
  feed: string;
  memory: RefObject<FeedRowMemory>;
  restart: () => void;
};

type MemorySlot = { current: FeedRowMemory };

export type RowSlots = {
  feed: string;
  topic: boolean;
  slot: MemorySlot;
  // The row a topic list replaced, kept for when the topic closes.
  beforeTopic: { feed: string; slot: MemorySlot } | null;
};

export const firstRowSlots = (feed: string, topic: boolean): RowSlots => ({
  feed,
  topic,
  slot: { current: emptyRowMemory(feed) },
  beforeTopic: null,
});

// A topic list (a #tag) gets a row of its own that starts at its first card
// with the map on its pin. Closing it gives back the row it replaced, card and
// camera. Any other feed change keeps the slot, so a restart carries over.
export function switchRowFeed(last: RowSlots, feed: string, topic: boolean): RowSlots {
  if (last.feed === feed) return last;
  const fresh = (): MemorySlot => ({ current: emptyRowMemory(feed, true) });
  if (topic) {
    const beforeTopic = last.topic ? last.beforeTopic : { feed: last.feed, slot: last.slot };
    return { feed, topic, slot: fresh(), beforeTopic };
  }
  if (last.topic) {
    const slot = last.beforeTopic?.feed === feed ? last.beforeTopic.slot : fresh();
    return { feed, topic, slot, beforeTopic: null };
  }
  return { ...last, feed };
}

export function useFeedRowMemory(feed: string, topic: boolean): FeedRow {
  const slots = useRef<RowSlots>(firstRowSlots(feed, topic));
  slots.current = switchRowFeed(slots.current, feed, topic);
  const [round, setRound] = useState(0);
  const restart = useCallback(() => {
    slots.current.slot.current = emptyRowMemory("", true);
    setRound((value) => value + 1);
  }, []);
  return { key: `${feed}:${round}`, feed, memory: slots.current.slot, restart };
}
