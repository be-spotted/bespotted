// The searches a person ran on this device, newest first. Kept on the
// device only, never sent anywhere, and dropped on sign-out.
export const RECENT_SEARCHES_STORE = "bespotted.search.recent.v1";
export const RECENT_SEARCH_LIMIT = 5;

const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();

export const withRecentSearch = (list: readonly string[], query: string): string[] => {
  const text = query.replace(/\s+/g, " ").trim();
  if (!text) return [...list];
  return [text, ...list.filter((item) => !same(item, text))].slice(0, RECENT_SEARCH_LIMIT);
};

export const withoutRecentSearch = (list: readonly string[], query: string): string[] =>
  list.filter((item) => !same(item, query));

export const parseRecentSearches = (raw: string | null): string[] => {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(value)) return [];
    return value
      .filter((item): item is string => typeof item === "string" && !!item.trim())
      .slice(0, RECENT_SEARCH_LIMIT);
  } catch {
    return [];
  }
};
