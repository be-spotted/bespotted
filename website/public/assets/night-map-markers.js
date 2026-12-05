// The pins, drawn by the map itself so they never lag behind it. A feature's id is its
// index, so stop number i is pin number i. While a stop is open the other pins step back,
// and only a pin that would really sit under its card fades out.
import { PIN } from "./night-map-frame.js";
import { drawHead, drawNote, HEAD_ANCHOR_OFFSET, HEAD_PIXEL_RATIO, NOTE_ANCHOR_OFFSET } from "./night-map-heads.js";
import { HUBS, PINS, STOPS } from "./night-map-tour.js";

const BACK = 0.78;
const FADE = { duration: 300, delay: 0 };
const VANISH_MS = 320;
const NOTE_IN_MS = 360;
const NOTE_FIRST = 180;
const NOTE_STEP = 90;
const easeOut = (t) => 1 - (1 - t) ** 3;
// Notes rest during flights, so they never crowd a moving map or get cut by its edge.
const NOTE_FADE = { duration: 240, delay: 0 };
const CLEARANCE = 14;
const FRAME_EDGE = 10;
const HEAD_TOP = PIN.MIDDLE + PIN.DISK;
const upright = {
  "icon-allow-overlap": true,
  "icon-ignore-placement": true,
  "icon-pitch-alignment": "viewport",
  "icon-rotation-alignment": "viewport",
  "icon-anchor": "bottom",
};
const on = ["boolean", ["feature-state", "on"], false];
const shown = (name) => ["coalesce", ["feature-state", name], 1];
const noteOpacity = (level) => ["*", shown("note"), level];
// Hubs do not step back with the posts: they are what the map is organised around.
const headOpacity = (level) => ["case", on, 0, ["*", shown("head"), ["case", ["get", "hub"], 1, level]]];
const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

export const createMarkers = (map, language, startScale) => {
  let scale = startScale;
  let focused = [];
  const pins = [...STOPS.map(({ center, kind, head }) => ({ at: center, kind, ...head })), ...PINS, ...HUBS];
  const boxes = [];
  const features = pins.map((pin, id) => {
    map.addImage(`head-${id}`, drawHead(pin), { pixelRatio: HEAD_PIXEL_RATIO });
    const text = pin.note?.[language];
    if (text) {
      const note = drawNote(text);
      map.addImage(`note-${id}`, note.image, { pixelRatio: HEAD_PIXEL_RATIO });
      boxes[id] = note.box;
    }
    return {
      type: "Feature",
      id,
      properties: { head: `head-${id}`, note: text ? `note-${id}` : "", hub: Boolean(pin.count) },
      geometry: { type: "Point", coordinates: pin.at },
    };
  });
  map.addSource("spots", { type: "geojson", data: { type: "FeatureCollection", features } });
  map.addLayer({
    id: "spot-head",
    type: "symbol",
    source: "spots",
    layout: { ...upright, "icon-image": ["get", "head"], "icon-offset": [0, HEAD_ANCHOR_OFFSET], "icon-size": scale },
    paint: { "icon-opacity": headOpacity(1), "icon-opacity-transition": FADE },
  });
  map.addLayer({
    id: "spot-note",
    type: "symbol",
    source: "spots",
    filter: ["!=", ["get", "note"], ""],
    layout: { ...upright, "icon-image": ["get", "note"], "icon-offset": [0, NOTE_ANCHOR_OFFSET], "icon-size": scale },
    paint: { "icon-opacity": noteOpacity(1), "icon-opacity-transition": NOTE_FADE },
  });

  // Only the few pins that change, for a moment, so this costs next to nothing.
  const fades = new Map();
  let fading = 0;
  const stateOf = (key, id) => fades.get(`${key}-${id}`)?.value ?? 1;
  const fadeTo = (key, id, to, ms = VANISH_MS, delay = 0) => {
    const name = `${key}-${id}`;
    fades.set(name, { key, id, from: stateOf(key, id), to, value: stateOf(key, id), ms, at: performance.now() + delay });
    if (!fading) fading = requestAnimationFrame(stepFades);
  };
  const stepFades = (now) => {
    fading = 0;
    for (const [name, fade] of fades) {
      if (fade.done) continue;
      const share = Math.min(1, Math.max(0, (now - fade.at) / fade.ms));
      fade.value = fade.from + (fade.to - fade.from) * easeOut(share);
      map.setFeatureState({ source: "spots", id: fade.id }, { [fade.key]: fade.value });
      if (share < 1) fading = fading || requestAnimationFrame(stepFades);
      else if (fade.key !== "head" || fade.to === 1) fades.delete(name);
      else fade.done = true;
    }
  };
  // The poster shows the notes, so the first stop keeps them instead of redrawing them.
  let notesOn = true;
  const clear = () => {
    for (const fade of [...fades.values()]) if (fade.key === "head") fadeTo("head", fade.id, 1);
    map.setPaintProperty("spot-head", "icon-opacity", headOpacity(1));
    map.setPaintProperty("spot-note", "icon-opacity", noteOpacity(0));
    notesOn = false;
  };
  // `card` and `frame` are boxes in the map's own pixels.
  const focus = (active, card, frame) => {
    const clearOf = {
      left: card.left - CLEARANCE,
      right: card.right + CLEARANCE,
      top: card.top - CLEARANCE,
      bottom: card.bottom + CLEARANCE,
    };
    const center = map.project(pins[active].at);
    const rising = [];
    pins.forEach((pin, id) => {
      if (id === active) return;
      const { x, y } = map.project(pin.at);
      const half = PIN.DISK * scale;
      const head = { left: x - half, right: x + half, top: y - HEAD_TOP * scale, bottom: y };
      const headOff = overlaps(head, clearOf);
      let noteOff = headOff;
      const box = boxes[id];
      if (box && !noteOff) {
        const note = {
          left: x - box.halfWidth * scale,
          right: x + box.halfWidth * scale,
          top: y - box.top * scale,
          bottom: y - box.bottom * scale,
        };
        noteOff =
          overlaps(note, clearOf) ||
          note.left < frame.left + FRAME_EDGE ||
          note.right > frame.right - FRAME_EDGE ||
          note.top < frame.top;
      }
      if (headOff) fadeTo("head", id, 0);
      if (!box) return;
      if (notesOn) {
        if (noteOff) fadeTo("note", id, 0);
        return;
      }
      fades.delete(`note-${id}`);
      map.setFeatureState({ source: "spots", id }, { note: 0 });
      if (!noteOff) rising.push({ id, away: Math.hypot(x - center.x, y - center.y) });
    });
    // Nearest first, so the notes spread out from the open pin.
    rising.sort((a, b) => a.away - b.away).forEach(({ id }, rank) => {
      fades.set(`note-${id}`, { key: "note", id, from: 0, to: 1, value: 0, ms: NOTE_IN_MS, at: performance.now() + NOTE_FIRST + rank * NOTE_STEP });
    });
    if (rising.length && !fading) fading = requestAnimationFrame(stepFades);
    notesOn = true;
    map.setPaintProperty("spot-head", "icon-opacity", headOpacity(BACK));
    map.setPaintProperty("spot-note", "icon-opacity", noteOpacity(1));
  };
  const setScale = (next) => {
    if (next === scale) return;
    scale = next;
    map.setLayoutProperty("spot-head", "icon-size", scale);
    map.setLayoutProperty("spot-note", "icon-size", scale);
  };
  const stop = () => {
    cancelAnimationFrame(fading);
    fades.clear();
  };
  return { focus, clear, setScale, stop };
};
