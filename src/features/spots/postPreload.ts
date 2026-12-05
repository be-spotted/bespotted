import { Image } from "expo-image";
import { PixelRatio, Platform } from "react-native";

import type { Spot } from "../../app/types";
import type { BespottedApi } from "../../lib/api/client";
import { mediaUrlFor } from "../../lib/media";
import { cachedMediaSource } from "../../lib/mediaUrl";
import { detailFirstPhotoCopy } from "./postMediaBox";
import { clearReplyPrefetch, prefetchReplies } from "./replyPrefetch";
import { isLocalOnlySpot } from "./storage";

// `screen`: the app's own frame, which the open post sizes its photo by.
type Preloader = { api: BespottedApi; demo: boolean; readOnlyGuest: boolean; screen: { width: number; height: number } };

let current: Preloader | null = null;
const warmed = new Set<string>();
const WARMED_KEPT = 40;
// Only the bytes on disk matter: the decoded copy is kept tiny and let go.
const WARM_SIZE = 32;
// A finger that stays this long is a press, not the start of a scroll, which
// ends the press sooner (onPressOut).
const HOLD_MS = 100;

let hold: ReturnType<typeof setTimeout> | null = null;

// The map screen's account, so a press anywhere can preload with it.
export function setPostPreloader(next: Preloader | null) {
  if (next?.api !== current?.api || next?.readOnlyGuest !== current?.readOnlyGuest) clearReplyPrefetch();
  current = next;
}

export function preloadOnHold(spot: Spot) {
  cancelPreloadHold();
  hold = setTimeout(() => {
    hold = null;
    preloadPost(spot);
  }, HOLD_MS);
}

export function cancelPreloadHold() {
  if (hold) clearTimeout(hold);
  hold = null;
}

// A finger lands on a post that opens on release: its first photo in the
// size the open post draws and its first replies start loading, so both are
// often there when it opens (webapp detailPhoto.ts preloadDetailPhoto).
export function preloadPost(spot: Spot) {
  const preloader = current;
  if (!preloader || preloader.demo || isLocalOnlySpot(spot)) return;
  if ((spot.repliesCount ?? 0) > 0) prefetchReplies(preloader.api, spot.id, preloader.readOnlyGuest);
  // On iOS a sized load keeps only its thumbnail, not the photo.
  if (Platform.OS !== "android") return;
  const { width, height } = preloader.screen;
  const uri = mediaUrlFor(detailFirstPhotoCopy(spot, { width, height, scale: PixelRatio.get() }));
  const source = cachedMediaSource(uri);
  if (!source?.cacheKey || warmed.has(source.cacheKey)) return;
  warmed.add(source.cacheKey);
  if (warmed.size > WARMED_KEPT) warmed.delete(warmed.values().next().value as string);
  // loadAsync, not prefetch: prefetch keys the cache by the full address, the
  // views by the address without its signature (cachedMediaSource).
  Image.loadAsync(source, { maxWidth: WARM_SIZE, maxHeight: WARM_SIZE }).then(
    (image) => image.release(),
    () => {
      if (source.cacheKey) warmed.delete(source.cacheKey);
    },
  );
}
