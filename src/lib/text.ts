import type { UserProfile } from "../app/types";

export const initialFor = (value: string) =>
  value.trim().slice(0, 1).toUpperCase() || "?";
export const normalizeSearchValue = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[łŁ]/g, "l")
    .toLowerCase();
export const searchTokensFor = (value: string) =>
  normalizeSearchValue(value)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
export const compactAddressParts = (items: Array<string | null | undefined>) => {
  const seen = new Set<string>();
  return items
    .map((item) => item?.trim())
    .filter((item): item is string => {
      if (!item) return false;
      const key = normalizeSearchValue(item);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};
export const normalizeProfileHandleInput = (value: string) =>
  value.trim().replace(/^@+/, "").toLowerCase();
export const sanitizeProfileHandleInput = (value: string) =>
  value
    .trim()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[łŁ]/g, "l")
    .replace(/^@+/, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 20);
export const fallbackProfileHandle = (userId: string) => {
  const normalized = userId
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9]+/g, "")
    .toLowerCase();
  return `u_${normalized || "profil"}`.slice(0, 20);
};
export const isEditableProfileHandle = (value: string) => {
  const normalized = normalizeProfileHandleInput(value);
  return (
    /^[a-z][a-z0-9_]{2,19}$/.test(normalized) &&
    !normalized.startsWith("u_") &&
    ![
      "admin",
      "administrator",
      "api",
      "bespotted",
      "help",
      "legal",
      "moderator",
      "privacy",
      "support",
    ].includes(normalized)
  );
};
export const profileHandleFor = (
  profile:
    | (Pick<UserProfile, "id" | "displayName"> &
        Partial<Pick<UserProfile, "handle">>)
    | null
    | undefined,
) => {
  const handle = normalizeProfileHandleInput(profile?.handle ?? "");
  return `@${handle || fallbackProfileHandle(profile?.id || "profil")}`;
};
export const hubIdForTopic = (topic: string) => `topic:${topic}`;
export const topicFromHubId = (hubId: string) =>
  hubId.startsWith("topic:") ? hubId.slice("topic:".length) : null;
export const topicIconFor = (topic: string) => {
  const normalized = normalizeSearchValue(topic).trim();
  if (["pomoc", "sasiadzka pomoc", "wolontariat"].includes(normalized)) {
    return "hand-heart-outline";
  }
  if (["zguba", "znalezione", "zagubione"].includes(normalized)) {
    return "magnify";
  }
  if (["oddam", "darowizna", "za darmo"].includes(normalized)) {
    return "gift-outline";
  }
  if (["bezpieczenstwo", "uwaga", "ostrzezenie"].includes(normalized)) {
    return "shield-alert-outline";
  }
  if (["meetup", "spotkanie", "sasiedzi"].includes(normalized)) {
    return "calendar-account-outline";
  }
  if (["sport", "bieganie"].includes(normalized)) return "run";
  if (["rower", "rowery"].includes(normalized)) return "bike";
  if (["kawa", "kawiarnia"].includes(normalized)) return "coffee-outline";
  if (["praca", "coworking"].includes(normalized)) return "briefcase-outline";
  if (["park", "rosliny", "spacer"].includes(normalized)) return "tree-outline";
  if (["ksiazki", "czytanie"].includes(normalized)) {
    return "book-open-page-variant-outline";
  }
  if (["wymiana", "zamienie"].includes(normalized)) return "swap-horizontal";
  if (["pies", "psy", "kot", "zwierzeta"].includes(normalized)) {
    return "paw-outline";
  }
  if (["jedzenie", "zywnosc"].includes(normalized)) return "food-apple-outline";
  if (["transport", "autobus", "komunikacja"].includes(normalized)) {
    return "bus";
  }
  return "message-text-outline";
};

// The server counts characters (code points); a length in UTF-16 units counts
// an emoji twice. A longer paste is cut at the limit; typing past it changes
// nothing.
export const textLength = (value: string) => Array.from(value).length;
export const withinLimit = (next: string, current: string, max: number) => {
  if (textLength(next) <= max) return next;
  return textLength(current) >= max ? current : Array.from(next).slice(0, max).join("");
};
