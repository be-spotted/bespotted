import type { PhotonFeature, PhotonProperties, PlaceSearchSuggestion } from "../../app/types";
import { PLACE_SEARCH_COUNTRY_CODE } from "../../lib/configConstants";
import { compactAddressParts } from "../../lib/text";

export const photonResultTypeFor = (properties: PhotonProperties) => {
  if (properties.type === "street" || properties.osm_key === "highway") {
    return "Ulica";
  }
  if (properties.type === "city" || properties.osm_value === "city") return "Miasto";
  if (properties.osm_key === "place") return "Miejscowość";
  if (properties.type === "house") return "Adres";
  return "Miejsce";
};

export const photonFeatureToSuggestion = (
  feature: PhotonFeature,
  index: number,
): PlaceSearchSuggestion | null => {
  const coordinates = feature.geometry?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
  const [longitude, latitude] = coordinates;
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null;

  const properties = feature.properties ?? {};
  if (properties.countrycode && properties.countrycode !== PLACE_SEARCH_COUNTRY_CODE) {
    return null;
  }

  // A stop is a highway object too, but it has a name and stands on a street.
  const isStreet =
    properties.type === "street" || (properties.osm_key === "highway" && !properties.street);
  const streetAddress = compactAddressParts([
    properties.street ?? (isStreet ? properties.name : null),
    properties.housenumber,
  ]).join(" ");
  // A named place (a university, a shop) is searched for by its name, not by the
  // street it stands on, which stays in the subtitle.
  const placeName = isStreet ? null : properties.name;
  const title = compactAddressParts([
    placeName,
    streetAddress,
    properties.district,
    properties.city,
  ])[0];
  if (!title) return null;

  // From the specific end, short enough for one line: the street of a named
  // place, its part of town, the town. No postcode and no country (results
  // are all Polish); the county and region only where there is no town.
  const town = properties.city ?? properties.locality;
  const part = properties.district ?? (properties.city ? properties.locality : null);
  const subtitle = compactAddressParts([
    placeName ? streetAddress : null,
    part && part !== title ? part : null,
    town && town !== title ? town : null,
    !town ? properties.county : null,
    !town ? properties.state : null,
  ]).join(" · ");
  const osmId =
    compactAddressParts([
      properties.osm_type,
      properties.osm_id == null ? null : String(properties.osm_id),
    ]).join("-") || `${longitude}:${latitude}:${index}`;

  return {
    kind: "place",
    id: `place-${osmId}`,
    title,
    subtitle,
    coordinate: [longitude, latitude],
    resultType: photonResultTypeFor(properties),
    ...(properties.osm_key ? { osmKey: properties.osm_key } : {}),
  };
};

const SAME_PLACE_METERS = 250;

const metersBetween = ([lonA, latA]: [number, number], [lonB, latB]: [number, number]) => {
  const x = (lonB - lonA) * Math.cos(((latA + latB) / 2) * (Math.PI / 180));
  return Math.hypot(x, latB - latA) * 111_320;
};

type Located = { title: string; subtitle: string; coordinate: [number, number] };

const TWIN_METERS = 100;

const sameName = (a: Located, b: Located) => a.title.toLocaleLowerCase() === b.title.toLocaleLowerCase();

/** The same name, close by: one place for a person, though the map has two objects. */
export const nearbySameName = (a: Located, b: Located) =>
  sameName(a, b) && metersBetween(a.coordinate, b.coordinate) < SAME_PLACE_METERS;

// In English, OpenStreetMap often names one object of a place in English and
// another in Polish: the market square and its pedestrian zone, the bus and
// the tram stop. Objects of a different class, close together, with the same
// line under them are one place under two names.
const translatedTwin = (a: PlaceSearchSuggestion, b: PlaceSearchSuggestion) =>
  !!a.osmKey &&
  !!b.osmKey &&
  a.osmKey !== b.osmKey &&
  a.subtitle === b.subtitle &&
  metersBetween(a.coordinate, b.coordinate) < TWIN_METERS;

/** Two results a person reads as one place: the same name, and the same line under it or close by. */
export const samePlace = (a: Located, b: Located) =>
  sameName(a, b) && (a.subtitle === b.subtitle || nearbySameName(a, b));

// OpenStreetMap often splits one place into several objects with the same
// name (the sides of a market square, a stop for each line). The list keeps
// only the first of them.
export const collapseSamePlaces = (suggestions: PlaceSearchSuggestion[]) =>
  suggestions.filter(
    (item, index) =>
      !suggestions.slice(0, index).some((earlier) => samePlace(earlier, item) || translatedTwin(earlier, item)),
  );
