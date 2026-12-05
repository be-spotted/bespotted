import type { FeatureCollection, Polygon } from "geojson";

import { circleRing, pointAtBearing } from "../hubCircle";
import { hubReachMeters, type HubPlace, type PlaceHubOverride } from "../placeHubs";
import { placingCircles } from "../placingCircles";

// range: where the new post lands. other: the places around it, faint.
export type PlacingCircleTone = "range" | "other";

export type PlacingCircleLabel = {
  id: string;
  name: string;
  // The circle's bottom edge, which the name hangs from.
  coordinate: [number, number];
  target: boolean;
};

export type PlacingCircleShapes = {
  data: FeatureCollection<Polygon>;
  labels: PlacingCircleLabel[];
  // The places named by a label, by hub id (spotLayout's place:… ids).
  circledHubIds: string[];
};

type Circle = { id: string; name: string; latitude: number; longitude: number; radiusMeters: number };

const labelOf = (circle: Circle, target: boolean): PlacingCircleLabel => {
  const edge = pointAtBearing(circle, circle.radiusMeters, Math.PI);
  return { id: circle.id, name: circle.name, coordinate: [edge.longitude, edge.latitude], target };
};

// The circles of places while a new post is placed, as on the web
// (webapp useDraftHubRange.ts and usePlacingCircles.ts): the reach of the
// place the pin lands in and the places an admin added around it.
export function placingCircleShapes(
  [longitude, latitude]: [number, number],
  overrides: readonly PlaceHubOverride[],
  target: HubPlace | null,
): PlacingCircleShapes {
  const targetId = target?.radiusMeters ? (target.overrideId ?? null) : null;
  const others = placingCircles({ latitude, longitude }, overrides, targetId);
  const range: Circle | null = target ? { ...target, radiusMeters: hubReachMeters(target) } : null;
  const toned = [
    ...(range ? [{ circle: range, tone: "range" as const }] : []),
    ...others.map((circle) => ({ circle, tone: "other" as const })),
  ];
  return {
    data: {
      type: "FeatureCollection",
      features: toned.map(({ circle, tone }) => ({
        type: "Feature",
        id: `${tone}|${circle.id}`,
        properties: { tone },
        geometry: { type: "Polygon", coordinates: [circleRing(circle, circle.radiusMeters)] },
      })),
    },
    labels: [...(range ? [labelOf(range, true)] : []), ...others.map((circle) => labelOf(circle, false))],
    circledHubIds: others.map((circle) => `place:custom:${circle.id}`),
  };
}
