import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MaplibreMap } from "maplibre-gl";

import { mapHoldMotion } from "@shared/ui/tokens/mapHoldMotion";

import { playHaptic } from "../../lib/haptics";
import { springEasing, supportsLinearEasing } from "../../lib/springEasing";
import { pinElement } from "./mapPinElement";
import { prefersReducedMotion } from "./motionTokens";

type MapHoldOptions = {
  enabled: boolean;
  // The composer's own pin is on the map: the one the hold grew gives way.
  placing: boolean;
  // Nothing of the map's own is under the finger: a pin or a square keeps its tap.
  freeAt: (point: [number, number]) => boolean;
  onHold: (coordinate: [number, number]) => void;
};

const BS_EASE = "cubic-bezier(0.2, 0, 0, 1)";
const GROW = "cubic-bezier(0.33, 1, 0.68, 1)";
const RING_R = 25;
const RING_LENGTH = 2 * Math.PI * RING_R;

// The pin and the ring around the finger, as one marker with its foot on the place.
function holdElement() {
  const root = document.createElement("div");
  root.className = "map-hold";
  const { ringPx } = mapHoldMotion;
  root.innerHTML =
    `<svg class="map-hold-ring" width="${ringPx}" height="${ringPx}" viewBox="0 0 ${ringPx} ${ringPx}" aria-hidden="true">` +
    `<circle class="map-hold-track" cx="${ringPx / 2}" cy="${ringPx / 2}" r="${RING_R}"/>` +
    `<circle class="map-hold-progress" cx="${ringPx / 2}" cy="${ringPx / 2}" r="${RING_R}" ` +
    `stroke-dasharray="${RING_LENGTH}" transform="rotate(-90 ${ringPx / 2} ${ringPx / 2})"/></svg>`;
  const pin = pinElement("hold-pin");
  root.appendChild(pin);
  return { root, pin, ring: root.querySelector<SVGElement>(".map-hold-ring"), progress: root.querySelector<SVGElement>(".map-hold-progress") };
}

type Hold = {
  pointer: number;
  x: number;
  y: number;
  coordinate: [number, number];
  timer: ReturnType<typeof setTimeout>;
  marker: maplibregl.Marker | null;
  pin: HTMLElement | null;
  // Held to the end: the post starts as the finger comes up.
  ready: boolean;
};

// A finger held still on the bare map starts a new post there: the post's
// pin grows under it, and held to the end it opens the composer on that
// place as the finger comes up (the map cannot fly to the pin under a finger
// that still holds it). A tap, a pan, a second finger and a mouse do nothing
// here.
export function useMapHold(map: MaplibreMap | null, options: MapHoldOptions) {
  const latest = useRef(options);
  latest.current = options;
  // The pin a finished hold left on the map, until the composer's pin is there.
  const grown = useRef<{ marker: maplibregl.Marker; timer: ReturnType<typeof setTimeout> } | null>(null);
  const quietUntil = useRef(-Infinity);

  useEffect(() => {
    if (!map) return;
    const container = map.getCanvasContainer();
    let hold: Hold | null = null;

    const goBack = (marker: maplibregl.Marker, pin: HTMLElement | null) => {
      const element = marker.getElement();
      const remove = () => marker.remove();
      if (!pin || prefersReducedMotion()) return remove();
      element.querySelector(".map-hold-ring")?.remove();
      const from = getComputedStyle(pin).transform;
      for (const animation of pin.getAnimations()) animation.cancel();
      pin.animate({ transform: [from, "scale(0)"] }, { duration: mapHoldMotion.backMs, easing: BS_EASE, fill: "forwards" }).onfinish = remove;
    };

    const cancel = () => {
      if (!hold) return;
      clearTimeout(hold.timer);
      if (hold.marker) goBack(hold.marker, hold.pin);
      hold = null;
    };

    const done = () => {
      if (!hold?.marker) return;
      hold.ready = true;
      const { marker, pin } = hold;
      const { settle } = mapHoldMotion;
      marker.getElement().querySelector(".map-hold-ring")?.remove();
      if (pin && !prefersReducedMotion()) {
        const easing = supportsLinearEasing() ? springEasing(settle.spring, settle.ms) : BS_EASE;
        pin.animate({ transform: [`scale(${settle.fromScale})`, "scale(1)"] }, { duration: settle.ms, easing });
      }
      playHaptic("hold");
    };

    const start = () => {
      if (!hold?.marker) return;
      const { marker, pin, coordinate } = hold;
      hold = null;
      const { handOverMs, quietMs } = mapHoldMotion;
      quietUntil.current = performance.now() + quietMs;
      // The start may be refused (publishing paused): then the pin goes back.
      const timer = setTimeout(() => {
        if (grown.current?.marker !== marker) return;
        grown.current = null;
        goBack(marker, pin);
      }, handOverMs);
      grown.current = { marker, timer };
      latest.current.onHold(coordinate);
    };

    const show = () => {
      if (!hold) return;
      const { root, pin, progress } = holdElement();
      hold.marker = new maplibregl.Marker({ element: root, anchor: "bottom" }).setLngLat(hold.coordinate).addTo(map);
      hold.pin = pin;
      const { holdMs } = mapHoldMotion;
      if (!prefersReducedMotion()) {
        pin.animate({ transform: ["scale(0)", "scale(1)"] }, { duration: holdMs, easing: GROW, fill: "forwards" });
        progress?.animate({ strokeDashoffset: [RING_LENGTH, 0] }, { duration: holdMs, easing: "linear", fill: "forwards" });
      }
      hold.timer = setTimeout(done, holdMs);
    };

    const onDown = (event: PointerEvent) => {
      // A second finger is a pinch.
      cancel();
      if (!event.isPrimary || event.pointerType === "mouse" || event.target !== map.getCanvas()) return;
      if (!latest.current.enabled) return;
      const box = container.getBoundingClientRect();
      const point: [number, number] = [event.clientX - box.left, event.clientY - box.top];
      if (!latest.current.freeAt(point)) return;
      const at = map.unproject(point);
      hold = {
        pointer: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        coordinate: [at.lng, at.lat],
        timer: setTimeout(show, mapHoldMotion.waitMs),
        marker: null,
        pin: null,
        ready: false,
      };
    };
    const onMove = (event: PointerEvent) => {
      if (!hold || hold.ready || event.pointerId !== hold.pointer) return;
      if (Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > mapHoldMotion.slopPx) cancel();
    };
    const onUp = (event: PointerEvent) => {
      if (!hold || event.pointerId !== hold.pointer) return;
      if (hold.ready && event.type === "pointerup") start();
      else cancel();
    };

    container.addEventListener("pointerdown", onDown);
    container.addEventListener("pointermove", onMove);
    container.addEventListener("pointerup", onUp);
    container.addEventListener("pointercancel", onUp);
    map.on("zoomstart", cancel);
    return () => {
      cancel();
      container.removeEventListener("pointerdown", onDown);
      container.removeEventListener("pointermove", onMove);
      container.removeEventListener("pointerup", onUp);
      container.removeEventListener("pointercancel", onUp);
      map.off("zoomstart", cancel);
      if (grown.current) {
        clearTimeout(grown.current.timer);
        grown.current.marker.remove();
        grown.current = null;
      }
    };
  }, [map]);

  // In the commit that puts the composer's pin on the map, so no frame has both or neither.
  useEffect(() => {
    if (!options.placing || !grown.current) return;
    clearTimeout(grown.current.timer);
    grown.current.marker.remove();
    grown.current = null;
  }, [options.placing]);

  return useRef({ justHeld: () => performance.now() < quietUntil.current }).current;
}
