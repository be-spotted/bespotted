// The live film: MapLibre flies through the tour's stops. Nothing plays until every tile
// of the loop is in memory, so the flights never wait for data.
import { loadHeadFont, loadHubPhotos } from "./night-map-heads.js";
import { createCameras, ORBIT_DEGREES } from "./night-map-camera.js";
import { createMarkers } from "./night-map-markers.js";
import { PIN_LEAVE } from "./night-map-pin.js";
import { STOPS } from "./night-map-tour.js";

const BASE = "/map/v5";
const HOLD = 3000;
const FLIGHT = 1800;
const RIVER = 1900;
const RIVER_STEPS = 24;
const RESUME_SHORTEST = 800;
const PHONE_RATIO = 1.5;
const DESKTOP_RATIO = 2;
const LOWEST_RATIO = 0.75;
const RATIO_STEP = 0.25;
const MAX_PIXELS = 3.2e6;
const SLOWEST_FPS = 24;
// Below this the flights look choppy. A fast monitor's own frame time is not the bar,
// or one busy flight at 144 Hz would blur the map for good.
const SMOOTH_FPS = 48;
const WORKERS = 2;
const SEARCH_STEPS = 16;
const orbitEase = (t) => (1 - Math.cos(Math.PI * t)) / 2;

const measureFrame = () =>
  new Promise((resolve) => {
    const times = [];
    const tick = (time) => {
      times.push(time);
      if (times.length < 21) {
        requestAnimationFrame(tick);
        return;
      }
      const gaps = times.slice(1).map((value, i) => value - times[i]).sort((x, y) => x - y);
      resolve(gaps[gaps.length >> 1]);
    };
    requestAnimationFrame(tick);
  });

export const createFilm = ({ frame, host, cards, pin, steps, onLost }) => {
  let map = null;
  let markers = null;
  let controller = null;
  let stopped = false;
  let index = 0;
  let arrived = true;
  let open = null;
  let pixelRatio = 1;
  let frameMs = 0;

  const { stopCamera, riverCamera, flightCamera, hasRiver } = createCameras(frame, host);
  const startRatio = () => {
    const pixels = host.offsetWidth * host.offsetHeight;
    const cap = Math.min(frame.phone.matches ? PHONE_RATIO : DESKTOP_RATIO, Math.sqrt(MAX_PIXELS / pixels));
    return Math.max(LOWEST_RATIO, Math.min(devicePixelRatio, cap));
  };

  // Not "idle", which also waits out fades after every preflight stop.
  const tilesReady = () =>
    new Promise((resolve) => {
      const check = () => {
        if (map.isMoving() || !map.areTilesLoaded()) return;
        map.off("render", check);
        resolve();
      };
      map.on("render", check);
      map.triggerRepaint();
    });
  // A fixed easing parks the hidden camera at that exact point of the real flight path.
  const preflight = async () => {
    for (let i = 0; i < STOPS.length; i += 1) {
      const next = (i + 1) % STOPS.length;
      for (const turned of [0, ORBIT_DEGREES / 2]) {
        map.jumpTo(stopCamera(i, turned));
        await tilesReady();
      }
      const steps = hasRiver(next) ? RIVER_STEPS : SEARCH_STEPS;
      for (let step = 1; step <= steps; step += 1) {
        map.jumpTo(flightCamera(next, step / steps));
        await tilesReady();
      }
    }
    // Steps cannot load everything the river pass needs when it moves this fast, so it is
    // also flown once at full speed while the poster still covers the map.
    for (let i = 0; i < STOPS.length; i += 1) {
      if (!hasRiver(i)) continue;
      await new Promise((resolve) => {
        const startedAt = performance.now();
        const tick = (now) => {
          if (stopped) return;
          const progress = Math.min(1, (now - startedAt) / RIVER);
          map.jumpTo(riverCamera(i, progress));
          if (progress < 1) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      });
      await tilesReady();
    }
    map.jumpTo(stopCamera(0));
    await tilesReady();
  };

  const placeOpenCard = () => {
    if (open === null) return;
    const { x, y } = map.project(STOPS[open].center);
    frame.placeCard(cards[STOPS[open].id], x, y);
    pin.place(x, y, frame.headScale());
  };
  const showCard = (i) => {
    open = i;
    placeOpenCard();
    const { x, y } = map.project(STOPS[i].center);
    const card = cards[STOPS[i].id];
    steps.forEach((step, n) => step.classList.toggle("is-on", n === i));
    pin.show(i, x, y, frame.headScale());
    card.classList.add("is-open");
    map.setFeatureState({ source: "spots", id: i }, { on: true });
    markers.focus(
      i,
      frame.cardFootprint(card),
      { left: 0, right: host.offsetWidth, top: frame.topEdge(), bottom: frame.bottomEdge() },
    );
  };
  const hideCard = (i, done) => {
    open = null;
    cards[STOPS[i].id].classList.remove("is-open");
    markers.clear();
    pin.hide(() => {
      if (!stopped) map.setFeatureState({ source: "spots", id: i }, { on: false });
      done?.();
    });
  };

  // Sharpness gives way first, and a device that still cannot fly keeps the poster.
  const adaptTo = (averageMs) => {
    if (!frameMs || averageMs <= Math.max(frameMs * 1.2, 1000 / SMOOTH_FPS)) return;
    if (pixelRatio > LOWEST_RATIO) {
      pixelRatio = Math.max(LOWEST_RATIO, pixelRatio - RATIO_STEP);
      map.setPixelRatio(pixelRatio);
    } else if (averageMs > 1000 / SLOWEST_FPS) {
      onLost();
    }
  };
  const moveCamera = (start, signal) =>
    new Promise((resolve, reject) => {
      const done = () => {
        signal.removeEventListener("abort", abort);
        resolve();
      };
      const abort = () => {
        map.off("moveend", done);
        map.stop();
        reject(signal.reason);
      };
      map.once("moveend", done);
      signal.addEventListener("abort", abort, { once: true });
      start();
    });
  // A resumed flight carries on from where the visitor paused it.
  let flown = 0;
  const flyTo = (i, signal) =>
    new Promise((resolve, reject) => {
      const length = hasRiver(i) ? RIVER : FLIGHT;
      const startedAt = performance.now() - flown * length;
      const tick = (now) => {
        if (signal.aborted) {
          reject(signal.reason);
          return;
        }
        flown = Math.min(1, (now - startedAt) / length);
        map.jumpTo(flightCamera(i, flown));
        if (flown < 1) {
          requestAnimationFrame(tick);
          return;
        }
        flown = 0;
        resolve();
      };
      requestAnimationFrame(tick);
    });
  const fly = async (i, signal) => {
    let frames = 0;
    let counting = true;
    const count = () => {
      frames += 1;
      if (counting) requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
    const startedAt = performance.now();
    try {
      await flyTo(i, signal);
    } finally {
      counting = false;
    }
    adaptTo((performance.now() - startedAt) / frames);
  };
  // The camera turns around the pin, so the pin and its card stay still while the
  // buildings slide. A resumed hold plays only what is left of its turn.
  const hold = async (i, signal) => {
    showCard(i);
    const { bearing } = STOPS[i].camera[frame.view()];
    const turn = ((bearing + ORBIT_DEGREES - map.getBearing() + 540) % 360) - 180;
    const left = Math.abs(turn) / ORBIT_DEGREES;
    const duration = Math.max(RESUME_SHORTEST, HOLD * Math.min(1, left));
    // Everything has left by the moment the camera stops, so the flight starts clean.
    let leaving = 0;
    const gone = new Promise((resolve) => {
      leaving = setTimeout(() => hideCard(i, resolve), Math.max(0, duration - PIN_LEAVE));
    });
    signal.addEventListener("abort", () => clearTimeout(leaving), { once: true });
    await moveCamera(() => map.easeTo({ ...stopCamera(i, ORBIT_DEGREES), duration, easing: orbitEase, essential: true }), signal);
    await gone;
  };

  const run = async () => {
    controller = new AbortController();
    const { signal } = controller;
    try {
      while (!signal.aborted) {
        if (!arrived) await fly(index, signal);
        arrived = true;
        await hold(index, signal);
        index = (index + 1) % STOPS.length;
        arrived = false;
      }
    } catch {
      if (!signal.aborted) onLost();
    }
  };

  const init = async () => {
    const maplibregl = await import(`${BASE}/maplibre-gl.mjs`);
    maplibregl.setWorkerCount(WORKERS);
    const style = await (await fetch(`${BASE}/style.json`)).json();
    if (stopped) return false;
    style.sources.openmaptiles.tiles = [`${location.origin}${BASE}/tiles/{z}/{x}/{y}.pbf`];
    frame.fitMap();
    pixelRatio = startRatio();
    map = new maplibregl.Map({
      container: host,
      style,
      ...stopCamera(0),
      interactive: false,
      attributionControl: false,
      pixelRatio,
      renderWorldCopies: false,
      fadeDuration: 0,
      cancelPendingTileRequestsWhileZooming: false,
      maxTileCacheSize: 300,
      // Otherwise the cache is sized by the view and throws away tiles the loop needs again.
      maxTileCacheZoomLevels: 40,
      canvasContextAttributes: { failIfMajorPerformanceCaveat: true, antialias: true },
    });
    // The bundle only has one tile zoom. Without this MapLibre parses every tile again for
    // each camera zoom it passes, so the map would drop tiles and stutter on the way down.
    map.once("styledata", () => {
      const source = map.getSource("openmaptiles");
      if (source) source.reparseOverscaled = false;
    });
    map.on("webglcontextlost", onLost);
    // Tiles the flight cannot see are not in the bundle.
    map.on("error", () => {});
    await new Promise((resolve) => map.once("load", resolve));
    if (stopped) return false;
    await Promise.all([loadHeadFont(), loadHubPhotos()]).catch(() => {});
    if (stopped) return false;
    markers = createMarkers(map, document.documentElement.lang === "en" ? "en" : "pl", frame.headScale());
    await preflight();
    if (stopped) return false;
    measureFrame().then((value) => {
      frameMs = value;
    });
    return true;
  };

  const halt = () => {
    controller?.abort();
    controller = null;
  };
  return {
    ready: init(),
    play: () => {
      if (!controller) run();
    },
    halt,
    isPlaying: () => Boolean(controller),
    // A breakpoint change moves the cameras onto other tiles, so the tour starts over
    // and walks its flights again. The stage shows the poster until that is done.
    restart: async () => {
      halt();
      for (let i = 0; i < STOPS.length; i += 1) {
        cards[STOPS[i].id].classList.remove("is-open");
        map.setFeatureState({ source: "spots", id: i }, { on: false });
      }
      open = null;
      markers.clear();
      pin.hide();
      index = 0;
      flown = 0;
      arrived = true;
      frame.fitMap();
      markers.setScale(frame.headScale());
      await preflight();
      if (!stopped) showCard(0);
    },
    resize: () => {
      frame.fitMap();
      markers.setScale(frame.headScale());
      requestAnimationFrame(placeOpenCard);
    },
    remove: () => {
      stopped = true;
      halt();
      open = null;
      markers?.stop();
      map?.remove();
      map = null;
    },
  };
};
