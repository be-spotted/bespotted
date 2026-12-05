import {
  mdiAccountGroupOutline,
  mdiBike,
  mdiBookOpenPageVariantOutline,
  mdiBookmarkOutline,
  mdiBriefcaseOutline,
  mdiBus,
  mdiCalendarAccountOutline,
  mdiCoffeeOutline,
  mdiFoodAppleOutline,
  mdiGiftOutline,
  mdiHandHeartOutline,
  mdiMagnify,
  mdiMessageTextOutline,
  mdiPawOutline,
  mdiRun,
  mdiShieldAlertOutline,
  mdiSwapHorizontal,
  mdiTreeOutline,
} from "@mdi/js";

// Icon names arrive as MaterialCommunityIcons strings from shared helpers
// (topicIconFor) and hub API payloads.
const ICONS_BY_NAME: Record<string, string> = {
  "account-group-outline": mdiAccountGroupOutline,
  bike: mdiBike,
  "book-open-page-variant-outline": mdiBookOpenPageVariantOutline,
  "bookmark-outline": mdiBookmarkOutline,
  "briefcase-outline": mdiBriefcaseOutline,
  bus: mdiBus,
  "calendar-account-outline": mdiCalendarAccountOutline,
  "coffee-outline": mdiCoffeeOutline,
  "food-apple-outline": mdiFoodAppleOutline,
  "gift-outline": mdiGiftOutline,
  "hand-heart-outline": mdiHandHeartOutline,
  magnify: mdiMagnify,
  "message-text-outline": mdiMessageTextOutline,
  "paw-outline": mdiPawOutline,
  run: mdiRun,
  "shield-alert-outline": mdiShieldAlertOutline,
  "swap-horizontal": mdiSwapHorizontal,
  "tree-outline": mdiTreeOutline,
};

export const iconPathFor = (name: string | null | undefined) =>
  (name && ICONS_BY_NAME[name]) || mdiMessageTextOutline;
