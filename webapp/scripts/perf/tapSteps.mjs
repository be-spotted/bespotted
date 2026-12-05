// The taps the interaction budget covers on the map screen (guest, English
// UI), in an order that keeps each target on screen (a hub marker hides once
// a post moves the camera). `target` is a selector, "pin" a point on a map pin, `swipe` a sideways
// drag on the card row; `ready` is the state that counts as the answer.
export function tapSteps(viewport) {
  const backToPosts = { name: "back from hub", target: '[aria-label="Back to posts"]', ready: '![aria-label="Back to posts"]' };
  const hub = { name: "tap hub", target: ".place-hub-button", ready: '[aria-label="Back to posts"]' };
  const pin = { name: "tap pin", target: "pin", ready: '.detail-sheet .detail-body, [aria-label="Back to posts"]' };
  const closePost = { name: "back from post", target: '.detail-sheet [aria-label="Back"]', ready: "!.detail-sheet" };
  if (viewport === "phone") {
    return [
      hub,
      backToPosts,
      { name: "open post from card", target: ".feed-card-open", ready: ".detail-sheet .detail-body" },
      closePost,
      { name: "card swipe", swipe: ".feed-cards", ready: null },
      { name: "open list", target: ".feed-puller", ready: ".post-row", settle: 1200 },
      { name: "open post from list", target: ".post-row .post-body", ready: ".detail-sheet .detail-body" },
      { ...closePost, name: "back from post (list)" },
      { name: "Map pill", target: ".feed-map-button", ready: ".feed-card-open" },
      pin,
      { name: "back from pin", key: "Escape", ready: '!.detail-sheet, [aria-label="Back to posts"]' },
      { name: "switch feed to events", target: ".feed-switcher-option:nth-of-type(2)", ready: ".feed-switcher-option:nth-of-type(2).active" },
      { name: "switch feed back", target: ".feed-switcher-option:nth-of-type(1)", ready: ".feed-switcher-option:nth-of-type(1).active" },
    ];
  }
  return [
    hub,
    backToPosts,
    { name: "open post from list", target: ".post-row .post-body", ready: ".detail-sheet .detail-body" },
    closePost,
    pin,
    { name: "back from pin", key: "Escape", ready: "!.detail-sheet" },
    { name: "switch feed to events", target: ".category-chip:nth-of-type(2)", ready: ".category-chip:nth-of-type(2).active" },
    { name: "switch feed back", target: ".category-chip:nth-of-type(1)", ready: ".category-chip:nth-of-type(1).active" },
  ];
}
