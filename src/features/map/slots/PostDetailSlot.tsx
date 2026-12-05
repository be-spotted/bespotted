import React, { startTransition, useCallback, useEffect, useReducer, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import type { SpotWithMetrics } from "../../../app/types";
import { SpotDetailSheet } from "../view/SpotDetailSheet";
import type { SlotContext } from "./shellSlots";

export type PostDetailSlotContext = SlotContext<typeof SpotDetailSheet> & { displayedSpots: SpotWithMetrics[] };

const Post = React.memo(SpotDetailSheet);
const WARM_AFTER_MS = 1500;

// A feed post without its media stands in for the first open post, so its
// views exist before the first tap and nothing loads for it.
const warmPost = (ctx: PostDetailSlotContext, spot: SpotWithMetrics): PostDetailSlotContext => {
  const selected = { ...spot, mediaKind: null, mediaUrl: null, imageUrl: null, imageSmallUrl: null, imageThumbUrl: null, imageMediumUrl: null, pictures: [] };
  return { ...ctx, selected, replying: selected };
};

function useWarm(ready: boolean) {
  const [warm, setWarm] = useState(false);
  useEffect(() => {
    if (warm || !ready) return;
    const timer = setTimeout(() => startTransition(() => setWarm(true)), WARM_AFTER_MS);
    return () => clearTimeout(timer);
  }, [ready, warm]);
  return warm;
}

// The open post, made once and kept. Every way out (its back arrow, the
// phone's Back, a pull) clears the selection; the post then stays on screen
// with what it showed while it shrinks back into its card or row, and is
// hidden once it is in: not drawn and out of the accessibility tree. The next
// tap only gives it the new post. It is built a moment after the feed is in.
// Hidden by display, not by React's Activity: Activity unmounts the effects,
// and Reanimated then drops the animated styles, so the first frame after it
// shows again had the post whole for one frame before its grow.
export function PostDetailSlot({ ctx }: { ctx: PostDetailSlotContext }) {
  const live = useRef<PostDetailSlotContext | null>(null);
  const last = useRef<PostDetailSlotContext | null>(null);
  const [, gone] = useReducer((count: number) => count + 1, 0);
  const firstSpot = ctx.displayedSpots[0];
  const warm = useWarm(!!firstSpot);
  if (ctx.selected) live.current = ctx;
  const onClosed = useCallback(() => {
    live.current = null;
    gone();
  }, []);
  const shown = ctx.selected ? ctx : live.current;
  if (shown) last.current = shown;
  else if (!last.current && warm && firstSpot) last.current = warmPost(ctx, firstSpot);
  const content = shown ?? last.current;
  if (!content) return null;
  return (
    <View
      pointerEvents="box-none"
      importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
      style={[StyleSheet.absoluteFill, !shown && styles.hidden]}
    >
      <Post ctx={content} closing={!ctx.selected} hidden={!shown} onClosed={onClosed} />
    </View>
  );
}

const styles = StyleSheet.create({ hidden: { display: "none" } });
