import { useCallback, useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MaplibreMap } from "maplibre-gl";

import type { SpotWithMetrics } from "@shared/app/types";
import { MAP_LEVELS } from "@shared/features/map/mapLevels";
import { PIN_BACK_OPACITY } from "@shared/features/map/spotPin";
import { isEventRunning } from "@shared/features/spots/eventTime";

import { isMapPoint } from "@shared/features/map/feed/mapSpotStore";
import { cardSwipe } from "./cardSwipe";
import type { GroupTransit } from "./groupTransitions";
import { spotFeatureId } from "./levelFeatures";
import { SPOT_BODY_LAYERS, SPOT_SOURCE_ID } from "./mapLayers";
import { prefersReducedMotion } from "./motionTokens";
import { breathFrame } from "./pinBreath";
import { createPinFades } from "./pinFades";
import { pinExpiry } from "@shared/features/map/pinExpiry";
import { pinLanding } from "@shared/features/map/pinLanding";
import { playPinLanding } from "./playPinLanding";
import { playPinOut } from "./playPinOut";
import { pinShift, type PinSpread } from "@shared/features/map/pinSpread";
import type { SpotHoverStore } from "./spotHover";
import { onPinPictureReady } from "./pinPictureStore";
import { drawSpotPin, PIN_ANCHOR_OFFSET, pinLookOf, redrawSpotPin, type PinLook } from "./spotPinImages";

const LEAVE_MS = 320;
const HOVER_HIDE_DELAY_MS = 160;
const HOVER_SHOW_DELAY_MS = 120;

type Target = { key: string; spot: SpotWithMetrics; hover: boolean };

type Entry = { target: Target; content: string; pin: maplibregl.Marker; look: PinLook; stopLanding?: () => void };

type OpenSpotOptions = {
  enabled: boolean;
  hover: SpotHoverStore | null;
  // Posts with a pin of their own at the map's current level.
  pinIds: Set<string>;
  pinScale: number;
  selected: SpotWithMetrics | null;
  spots: SpotWithMetrics[];
  spread: PinSpread;
  // Posts whose pin is a moving copy while groups split or merge.
  transit: GroupTransit;
};

const coordinateOf = (target: Target): [number, number] => [target.spot.longitude, target.spot.latitude];

// What only a new marker can show. The drawing itself (the ring that runs
// down, a new picture URL for the same picture) is redrawn in place, so the
// open pin never shrinks and grows again by itself.
const contentKeyOf = (target: Target, now: number, pinScale: number, shift: [number, number]) =>
  JSON.stringify([isEventRunning(target.spot, now), pinScale, shift]);

// The one open marker: its pin grows from its tip out of the map's own drawing,
// and the other pins step back. The map shows no card: the post is read in the
// feed, which scrolls to it, or in its detail.
export function useOpenSpotMarker(map: MaplibreMap | null, options: OpenSpotOptions) {
  const latest = useRef(options);
  latest.current = options;
  const syncRef = useRef<() => void>(() => undefined);
  const refreshCoveredRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!map) return;
    const fades = createPinFades(map);
    let open: Entry | null = null;
    const drawn = new Set<Entry>();
    let hoverTimer: ReturnType<typeof setTimeout> | undefined;
    const leaving = new Set<ReturnType<typeof setTimeout>>();
    const goingOut = new Set<() => void>();
    // The pin of the card a swipe of the phone row is bringing in, grown as
    // far as the swipe is (cardSwipe.ts).
    let preview: Entry | null = null;
    // The swipe has chosen its card: the pins are no longer the finger's.
    let swipeOver = false;

    // A spot inside a group has no pin of its own to grow, nor has one whose
    // pin is still moving to its place. A post known only by its point has
    // no card to show until its card loads.
    const spotOf = (id: string) => {
      const { pinIds, spots, transit } = latest.current;
      const spot = pinIds.has(id) && !transit.has(id) ? spots.find((item) => item.id === id) : null;
      return spot && !isMapPoint(spot) ? spot : null;
    };

    const wanted = (): Target | null => {
      const { enabled, hover, selected } = latest.current;
      if (!enabled) return null;
      const hovered = hover?.get() ?? null;
      const fromMap = hovered?.source === "map" ? spotOf(hovered.id) : null;
      if (fromMap) return { key: fromMap.id, spot: fromMap, hover: true };
      const chosen = selected ? spotOf(selected.id) : null;
      if (chosen) return { key: chosen.id, spot: chosen, hover: false };
      const fromFeed = hovered?.source === "feed" ? spotOf(hovered.id) : null;
      return fromFeed ? { key: fromFeed.id, spot: fromFeed, hover: true } : null;
    };

    const shiftOf = (target: Target) => pinShift(latest.current.spread, target.spot.id, latest.current.pinScale);

    // The note of the open pin or the open post would only repeat what the
    // feed or the post's detail already shows, and a pin that has not landed
    // yet has nothing to hang a note on. The ring of a running meetup
    // (useMeetupBreath) is laid on the map's own pin, so it goes with the note.
    const quietNotes = (entry: Entry | null) => {
      const quiet = new Set([entry?.target.key, latest.current.selected?.id, pinLanding.held(), preview?.target.key]);
      for (const note of map.getContainer().querySelectorAll<HTMLElement>(".spot-note, .pin-breath[data-spot-id]")) {
        note.classList.toggle("is-covered", quiet.has(note.dataset.spotId));
      }
    };

    const hideCovered = (entry: Entry | null) => {
      const levels = new Map<number, number>();
      const hidden = new Set<number>();
      const grown = new Set([...drawn].map((item) => item.target.key));
      // A pin its marker draws grown is hidden at once: it grows from its tip,
      // so the map's own copy would peek out under it. It is hidden by id on
      // every level, not by what is drawn now: a pin opened off screen (a card
      // swipe flying the map to it) comes into view during the move.
      for (const key of grown) {
        for (const { level } of MAP_LEVELS) {
          const id = spotFeatureId(level, key);
          levels.set(id, 0);
          hidden.add(id);
        }
      }
      // Any open pin sets the other posts back.
      if (entry && map.getLayer(SPOT_BODY_LAYERS[0])) {
        for (const feature of map.queryRenderedFeatures({ layers: SPOT_BODY_LAYERS })) {
          if (typeof feature.id !== "number") continue;
          const spotId = feature.properties?.spotId;
          if (!grown.has(spotId) && spotId !== entry.target.key) levels.set(feature.id, PIN_BACK_OPACITY);
        }
      }
      fades.setLevels(levels, hidden);
      quietNotes(entry);
    };

    // The pin of the post just published is not drawn by the map until it
    // has landed. Its feature may not be in the source yet, so every level's
    // id is told: the state waits there for the feature.
    let held: string | null = null;
    const holdLanding = () => {
      const next = pinLanding.held();
      if (next === held || !map.getSource(SPOT_SOURCE_ID)) return;
      for (const [id, landing] of [[held, false], [next, true]] as const) {
        if (!id) continue;
        for (const { level } of MAP_LEVELS) {
          map.setFeatureState({ source: SPOT_SOURCE_ID, id: spotFeatureId(level, id) }, { landing });
        }
      }
      held = next;
      quietNotes(open);
    };

    // While a swipe holds a pin, its size is the swipe's share of the open
    // size (mapPreviews.css); let go, it eases to where its classes put it.
    const follow = (entry: Entry, share: number | null) => {
      const element = entry.pin.getElement();
      element.classList.toggle("is-swiping", share !== null);
      if (share !== null) element.style.setProperty("--open-share", share.toFixed(3));
    };

    const close = (entry: Entry) => {
      entry.stopLanding?.();
      follow(entry, null);
      entry.pin.getElement().classList.remove("is-open");
      const timer = setTimeout(() => {
        leaving.delete(timer);
        entry.pin.remove();
        if (drawn.delete(entry)) hideCovered(open);
      }, LEAVE_MS);
      leaving.add(timer);
    };

    // The post's time ended with its pin open: this pin is the one seen, so
    // it goes out itself (the map's own pin is hidden under it, its copy too).
    const goOut = (entry: Entry) => {
      entry.stopLanding?.();
      follow(entry, null);
      const element = entry.pin.getElement();
      element.querySelector(".pin-breath-frame")?.remove();
      const canvas = element.querySelector("canvas");
      const gone = () => {
        goingOut.delete(stop);
        entry.pin.remove();
        if (drawn.delete(entry)) hideCovered(open);
      };
      const stop: () => void = !canvas || prefersReducedMotion() ? gone : playPinOut(canvas, gone);
      if (stop === gone) gone();
      else goingOut.add(stop);
    };

    // A pin that starts moving takes its open marker along at once: the copy
    // draws it, so the marker must not shrink in place behind it.
    const dropNow = (entry: Entry) => {
      entry.stopLanding?.();
      entry.pin.remove();
      drawn.delete(entry);
      if (preview === entry) preview = null;
    };

    const dropPreview = () => {
      const entry = preview;
      preview = null;
      if (entry) close(entry);
    };

    const refreshCovered = () => hideCovered(open);

    const redraw = (entry: Entry, now: number) => {
      const look = pinLookOf(entry.target.spot, now);
      if (entry.stopLanding || JSON.stringify(look) === JSON.stringify(entry.look)) return;
      entry.look = look;
      const canvas = entry.pin.getElement().querySelector("canvas");
      if (canvas) redrawSpotPin(canvas, look);
    };

    const mount = (target: Target, content: string, now: number, className: string) => {
      const { pinScale } = latest.current;
      const element = document.createElement("div");
      element.className = className;
      element.style.setProperty("--pin-scale", String(pinScale));
      const look = pinLookOf(target.spot, now);
      const canvas = drawSpotPin(look);
      element.appendChild(canvas);
      // A meetup that is running keeps its breath while its pin is this one.
      if (isEventRunning(target.spot, now) && !prefersReducedMotion()) element.appendChild(breathFrame(pinScale, now));
      const [shiftX, shiftY] = shiftOf(target);
      const pin = new maplibregl.Marker({
        element,
        anchor: "bottom",
        offset: [shiftX, PIN_ANCHOR_OFFSET * pinScale + shiftY],
      })
        .setLngLat(coordinateOf(target))
        .addTo(map);
      const entry: Entry = { target, content, pin, look };
      drawn.add(entry);
      return { entry, element, canvas };
    };

    const show = (target: Target, content: string, now: number) => {
      // A pin that lands falls in at its open size: the map has no drawing of
      // it to grow from.
      const lands = pinLanding.take(target.key);
      const { entry, element, canvas } = mount(target, content, now, lands ? "spot-open-pin is-open" : "spot-open-pin");
      const { look } = entry;
      if (lands) {
        entry.stopLanding = playPinLanding({
          element,
          canvas,
          look,
          redraw: (next) => redrawSpotPin(canvas, next),
          onDone: () => {
            entry.stopLanding = undefined;
            pinLanding.end(target.key);
          },
        });
      } else {
        // It starts on the map's own drawing, so the first frame matches it.
        element.getBoundingClientRect();
        element.classList.add("is-open");
      }
      hideCovered(entry);
      return entry;
    };

    const sync = () => {
      clearTimeout(hoverTimer);
      const target = wanted();
      const now = Date.now();
      const content = target ? contentKeyOf(target, now, latest.current.pinScale, shiftOf(target)) : "";
      if (open && target && open.target.key === target.key && open.content === content) {
        open.target = target;
        redraw(open, now);
        quietNotes(open);
        return;
      }
      const moving = !!open && latest.current.transit.has(open.target.key);
      if (open && pinExpiry.goingOut(open.target.key, now)) goOut(open);
      else if (open && moving) dropNow(open);
      else if (open) close(open);
      if (cardSwipe.get()) swipeOver = true;
      if (target && preview?.target.key === target.key) {
        // The pin the swipe grew is the one to open: it goes on from its size.
        open = preview;
        preview = null;
        open.target = target;
        open.content = content;
        redraw(open, now);
        follow(open, null);
        open.pin.getElement().classList.add("is-open");
        hideCovered(open);
      } else open = target ? show(target, content, now) : null;
      if (!open) hideCovered(null);
    };

    // The row of phone cards is between two cards: each one's pin is as open
    // as its card is in view. The open pin gives way as its card leaves, and
    // the nearer other card's pin grows; a card the swipe has left behind
    // is at rest size.
    const onSwipe = () => {
      const swipe = cardSwipe.get();
      if (!swipe) {
        swipeOver = false;
        // The row rests on its card. Its pin opens now, from the size the
        // swipe left it at, instead of after the wait a hover gets.
        sync();
      }
      const held = swipe && !swipeOver && open?.target.hover ? open : null;
      if (!swipe || !held) {
        if (open) follow(open, null);
        dropPreview();
        return;
      }
      const shareOf = (id: string) => (id === swipe.leftId ? 1 - swipe.share : id === swipe.rightId ? swipe.share : 0);
      follow(held, shareOf(held.target.key));
      const [otherId] = [swipe.leftId, swipe.rightId]
        .filter((id) => id !== held.target.key)
        .sort((a, b) => shareOf(b) - shareOf(a));
      if (preview?.target.key !== otherId) {
        dropPreview();
        const spot = spotOf(otherId);
        if (spot) {
          const target = { key: spot.id, spot, hover: true };
          const now = Date.now();
          const content = contentKeyOf(target, now, latest.current.pinScale, shiftOf(target));
          preview = mount(target, content, now, "spot-open-pin is-swiping").entry;
          hideCovered(held);
        }
      }
      if (preview) follow(preview, shareOf(otherId));
    };

    const scheduleSync = () => {
      clearTimeout(hoverTimer);
      const target = wanted();
      // Crossing from a pin to its note must not close and reopen it, nor hand
      // it to the selected spot.
      if (open?.target.hover && !target?.hover) hoverTimer = setTimeout(sync, HOVER_HIDE_DELAY_MS);
      // A mouse passing over markers opens none of them: it has to rest on one.
      else if (target?.hover && target.key !== open?.target.key) hoverTimer = setTimeout(sync, HOVER_SHOW_DELAY_MS);
      else sync();
    };
    syncRef.current = scheduleSync;
    refreshCoveredRef.current = refreshCovered;

    const unsubscribe = latest.current.hover?.subscribe(scheduleSync);
    const stopLandings = pinLanding.subscribe(holdLanding);
    const stopSwipe = cardSwipe.subscribe(onSwipe);
    holdLanding();
    const stopTransit = latest.current.transit.subscribe(() => {
      for (const entry of [...drawn]) if (entry !== open && latest.current.transit.has(entry.target.key)) dropNow(entry);
      sync();
    });
    // A new style drops every feature state, the held pin's too.
    const onStyleLoad = () => {
      fades.forget();
      held = null;
      holdLanding();
    };
    // New data moves the features, and with them the pins to set back.
    const onSettled = () => {
      scheduleSync();
      refreshCovered();
    };
    const onSourceData = (event: maplibregl.MapSourceDataEvent) => {
      if (event.sourceId === SPOT_SOURCE_ID && event.isSourceLoaded) onSettled();
    };
    // The open pin is drawn once, outside the map's images: when its picture
    // arrives later, it is drawn again in place, never left on a plain face.
    const stopPictures = onPinPictureReady((picture) => {
      for (const entry of drawn) {
        const canvas = entry.look.picture === picture ? entry.pin.getElement().querySelector("canvas") : null;
        if (canvas) redrawSpotPin(canvas, entry.look);
      }
    });
    map.on("moveend", onSettled);
    map.on("idle", onSettled);
    map.on("sourcedata", onSourceData);
    map.on("style.load", onStyleLoad);
    return () => {
      clearTimeout(hoverTimer);
      for (const timer of leaving) clearTimeout(timer);
      for (const stop of [...goingOut]) stop();
      unsubscribe?.();
      stopLandings();
      stopSwipe();
      preview?.pin.remove();
      preview = null;
      for (const entry of drawn) entry.stopLanding?.();
      stopPictures();
      stopTransit();
      map.off("moveend", onSettled);
      map.off("idle", onSettled);
      map.off("sourcedata", onSourceData);
      map.off("style.load", onStyleLoad);
      fades.stop();
      open?.pin.remove();
      open = null;
      syncRef.current = () => undefined;
      refreshCoveredRef.current = () => undefined;
    };
  }, [map, options.hover]);

  const { enabled, pinIds, selected, spots, spread, pinScale } = options;
  useEffect(() => {
    syncRef.current();
  }, [enabled, pinIds, selected, spots, spread, pinScale]);

  // Notes are placed a frame after the map settles, so they ask for this pass.
  const refreshCovered = useCallback(() => refreshCoveredRef.current(), []);

  return { refreshCovered };
}
