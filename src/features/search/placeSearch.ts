import type { AppLanguage, PhotonResponse, PlaceSearchSuggestion } from "../../app/types";
import { PLACE_SEARCH_COUNTRY_CODE, PLACE_SEARCH_HEADERS, PLACE_SEARCH_URL } from "../../lib/config";
import { collapseSamePlaces, photonFeatureToSuggestion } from "./photonSuggestion";

export const fetchPlaceSuggestions = async ({
  query,
  bias,
  limit,
  language,
  signal,
}: {
  query: string;
  language: AppLanguage;
  bias: [number, number] | null;
  limit: number;
  signal?: AbortSignal;
}) => {
  const url = new URL(PLACE_SEARCH_URL);
  url.searchParams.set("q", query);
  url.searchParams.set("limit", String(limit));
  // Photon has no Polish; "default" gives the local (Polish) names.
  url.searchParams.set("lang", language === "en" ? "en" : "default");
  url.searchParams.set("countrycode", PLACE_SEARCH_COUNTRY_CODE);
  url.searchParams.set("dedupe", "1");
  if (bias) {
    url.searchParams.set("lon", String(bias[0]));
    url.searchParams.set("lat", String(bias[1]));
    url.searchParams.set("zoom", "13");
    url.searchParams.set("location_bias_scale", "0.25");
  }

  const response = await fetch(url.toString(), { signal, headers: PLACE_SEARCH_HEADERS });
  if (!response.ok) throw new Error(`Place search failed: ${response.status}`);
  const payload = (await response.json()) as PhotonResponse;
  return collapseSamePlaces(
    (payload.features ?? [])
      .map(photonFeatureToSuggestion)
      .filter((item): item is PlaceSearchSuggestion => !!item),
  );
};


