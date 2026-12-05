import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { FlatList } from "react-native";

import { createScrollMemory } from "./feedScrollMemory";

// A returning list may still be loading: the offset is applied again as its
// content grows, until it holds or the person scrolls.
const HELD_PX = 2;

export type FeedListScroll = {
  onOffset: (y: number) => void;
  onContentSizeChange: () => void;
  onScrollBeginDrag: () => void;
};

export function useFeedScrollMemory<Row>(listRef: RefObject<FlatList<Row> | null>, key: string) {
  const [memory] = useState(createScrollMemory);
  const offset = useRef(0);
  const shownKey = useRef(key);
  const pending = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (shownKey.current === key) return;
    const target = memory.switchList(shownKey.current, offset.current, key);
    shownKey.current = key;
    offset.current = target;
    pending.current = target > 0 ? target : null;
    listRef.current?.scrollToOffset({ offset: target, animated: false });
  }, [key, listRef, memory]);

  const scroll = useMemo<FeedListScroll>(
    () => ({
      onOffset: (y) => {
        offset.current = y;
        if (pending.current !== null && Math.abs(y - pending.current) < HELD_PX) pending.current = null;
      },
      onContentSizeChange: () => {
        if (pending.current !== null) listRef.current?.scrollToOffset({ offset: pending.current, animated: false });
      },
      onScrollBeginDrag: () => {
        pending.current = null;
      },
    }),
    [listRef],
  );

  return { scroll, restartNext: memory.restartNext };
}
