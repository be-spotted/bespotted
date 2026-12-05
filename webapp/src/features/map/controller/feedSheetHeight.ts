import { FEED_PEEK_HEIGHT } from "@shared/features/map/feed/sheetStops";

// Map state of the phone feed: the switcher line plus one post card, matching
// styles/feedSwitcher.css and styles/feedCarousel.css. The app uses the same.
export { FEED_PEEK_HEIGHT };

// env() is CSS only, so a probe reads the home indicator inset for the stops.
export const readBottomInset = () => {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;height:env(safe-area-inset-bottom)";
  document.body.appendChild(probe);
  const inset = probe.getBoundingClientRect().height;
  probe.remove();
  return inset;
};
