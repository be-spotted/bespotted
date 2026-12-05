import { makeMutable } from "react-native-reanimated";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import type { CardSwipe } from "../feed/cardSwipe";

export type { CardSwipe };

// What the shell gives the card row under the map (docs/UI_GUIDELINES.md,
// "Phone"). The card row package replaces FeedCardRow and keeps these props.
export type FeedCardRowProps = {
  spots: readonly SpotWithMetrics[];
  language: AppLanguage;
  // Changes when the feed starts over (a feed name tapped, another feed): the
  // row goes back to its first card.
  restartKey: string;
  width: number;
  height: number;
  // The card the row stops on. The shell moves the camera so its pin stands
  // in the map above the cards (view/mapCameraApi.ts focusSpot).
  onFocusCard: (spot: SpotWithMetrics) => void;
  onOpenCard: (spot: SpotWithMetrics) => void;
};

// While a finger swipes the card row (and through the glide that follows it),
// the two cards it is between and how far it is from the left one; null at
// rest, after a scroll the code started, and with reduced motion. Written on
// the UI thread by the row's scroll handler, so a pin can follow the swipe in
// a worklet without a React render (webapp cardSwipe.ts). One row, one value.
export const cardRowSwipe = makeMutable<CardSwipe | null>(null);
