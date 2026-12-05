import { MIN_PLACE_SUGGEST_QUERY_LENGTH, MIN_SEARCH_QUERY_LENGTH } from "../../../lib/configConstants";

export type SearchScope = {
  peopleOnly: boolean;
  profilePhrase: string;
  generalQuery: string;
  panelOpen: boolean;
  emptyEligible: boolean;
};

export function searchScope(rawQuery: string): SearchScope {
  const trimmed = rawQuery.trim();
  const peopleOnly = trimmed.startsWith("@");
  const profilePhrase = peopleOnly ? trimmed.replace(/^@+/, "").trim() : trimmed;
  const scopedQuery = peopleOnly ? "" : trimmed;
  return {
    peopleOnly,
    profilePhrase,
    generalQuery: scopedQuery,
    panelOpen: profilePhrase.length >= MIN_SEARCH_QUERY_LENGTH,
    emptyEligible: peopleOnly
      ? profilePhrase.length >= MIN_SEARCH_QUERY_LENGTH
      : trimmed.length >= MIN_PLACE_SUGGEST_QUERY_LENGTH,
  };
}
