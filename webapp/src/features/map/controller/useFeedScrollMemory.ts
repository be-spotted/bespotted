import { useEffect, useLayoutEffect, useRef } from "react";

import type { MapCtx } from "./useTrustPanelsWeb";

// The map state's inert preview of the list top is not the list.
const LIST_SELECTOR = ".feed-frame .feed-content:not([inert])";
// A list that comes back may still be loading; the position is tried for a
// short while until the content is tall enough, or until the person moves it.
const RESTORE_FRAMES = 60;
const USER_INPUT = ["touchstart", "wheel", "pointerdown", "keydown"] as const;

export type FeedScrollCtx = Pick<
  MapCtx,
  "wide" | "activeHubId" | "feedFollowingOnly" | "activeFeedArea" | "spotGroup"
>;

// Which list is shown: the same feed in the same area, or the same group.
const listKey = (c: FeedScrollCtx) =>
  [
    c.activeHubId,
    c.feedFollowingOnly ? "following" : "all",
    c.activeFeedArea ? c.activeFeedArea.center.join(",") : "near",
    c.spotGroup?.id ?? "",
  ].join("|");

function restoreScroll(list: HTMLElement, top: number) {
  let frames = 0;
  let stopped = false;
  const stop = () => {
    stopped = true;
    for (const type of USER_INPUT) list.removeEventListener(type, stop);
  };
  for (const type of USER_INPUT) list.addEventListener(type, stop, { passive: true });
  const step = () => {
    if (stopped || !list.isConnected) return stop();
    list.scrollTop = top;
    if (Math.abs(list.scrollTop - top) < 2 || ++frames > RESTORE_FRAMES) return stop();
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// On a phone the list is taken off the page in the map state (a post over the
// whole screen leaves it in place). When the same list comes back, it is at
// the place the person left it.
export function useFeedScrollMemory(c: FeedScrollCtx) {
  const shownList = useRef<HTMLElement | null>(null);
  const saved = useRef<{ key: string; top: number } | null>(null);
  const key = listKey(c);
  const keyRef = useRef(key);
  keyRef.current = key;
  const { wide } = c;

  useLayoutEffect(() => {
    if (wide) return;
    const list = document.querySelector<HTMLElement>(LIST_SELECTOR);
    if (list === shownList.current) return;
    shownList.current = list;
    if (!list) return;
    const memory = saved.current;
    if (memory && memory.key === keyRef.current && memory.top > 0) restoreScroll(list, memory.top);
    const onScroll = () => {
      saved.current = { key: keyRef.current, top: list.scrollTop };
    };
    list.addEventListener("scroll", onScroll, { passive: true });
    return undefined;
  });

  useEffect(() => {
    if (saved.current && saved.current.key !== key && !shownList.current?.isConnected) saved.current = null;
  }, [key]);
}
