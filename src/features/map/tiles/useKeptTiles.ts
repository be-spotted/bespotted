import { OfflineManager } from "@maplibre/maplibre-react-native";
import { useEffect, useRef } from "react";

import { INITIAL_CENTER } from "../../../lib/configConstants";
import { fetchStyle, storedStyle } from "../useResolvedMapStyle";
import { mapView } from "../view/mapViewStore";
import { readLastFix } from "../view/startCameraStore";
import { planTilePacks, tileJsonUrl, tilesAddress, type KeptPack } from "./tilePacks";

// The map's own cache of tiles it has shown. MapLibre keeps 50 MB by default,
// which a few evenings of looking around fill.
const SHOWN_TILES_BYTES = 256 * 1024 * 1024;
// The first frames, the feed and the pins come first.
const START_DELAY_MS = 6000;
// Below this zoom the map shows a region, not a place someone lives in.
const HOME_MIN_ZOOM = 10;

const quiet = () => undefined;
const done = new Set<string>();

async function homePoint(userPosition: [number, number] | null): Promise<[number, number]> {
  const fix = userPosition ?? (await readLastFix());
  if (fix) return fix;
  const rest = mapView.getRest();
  return rest && rest.zoom >= HOME_MIN_ZOOM ? rest.center : INITIAL_CENTER;
}

async function keepTiles(styleUrl: string, userPosition: [number, number] | null) {
  await OfflineManager.setMaximumAmbientCacheSize(SHOWN_TILES_BYTES);
  const style = (await storedStyle(styleUrl)) ?? (await fetchStyle([styleUrl]));
  const jsonUrl = tileJsonUrl(style);
  const tileJson: unknown = jsonUrl ? await fetch(jsonUrl).then((response) => (response.ok ? response.json() : null)) : null;
  const tiles = tilesAddress(style, tileJson);
  if (!tiles) return;
  const kept = await OfflineManager.getPacks();
  const unfinished = new Set<string>();
  for (const pack of kept) {
    if ((await pack.status()).state !== "complete") unfinished.add(pack.id);
  }
  const packs: KeptPack[] = kept.map((pack) => ({ id: pack.id, bounds: pack.bounds, metadata: pack.metadata }));
  const plan = planTilePacks({ packs, unfinished, home: await homePoint(userPosition), styleUrl, tiles });
  OfflineManager.setProgressEventThrottle(5000);
  for (const id of plan.remove) await OfflineManager.deletePack(id);
  for (const id of plan.resume) await (await OfflineManager.getPack(id)).resume();
  for (const order of plan.create) await OfflineManager.createPack(order, quiet, quiet);
}

/**
 * Keeps the base map of the person's surroundings and of Poland on the phone
 * (tilePacks.ts), once per run and map style. A failure costs nothing: the map
 * loads its tiles from the network as before.
 */
export function useKeptTiles(styleUrl: string, userPosition: [number, number] | null) {
  const position = useRef(userPosition);
  useEffect(() => {
    position.current = userPosition;
  }, [userPosition]);
  useEffect(() => {
    if (done.has(styleUrl)) return;
    const timer = setTimeout(() => {
      done.add(styleUrl);
      keepTiles(styleUrl, position.current).catch(() => done.delete(styleUrl));
    }, START_DELAY_MS);
    return () => clearTimeout(timer);
  }, [styleUrl]);
}
