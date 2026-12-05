import * as maplibregl from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

// maplibre-gl 6 loads its worker from a sibling URL that the production
// bundle does not emit; ship it as an asset and point maplibre at it.
maplibregl.setWorkerUrl(workerUrl);
