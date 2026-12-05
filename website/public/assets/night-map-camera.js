// Where the camera is at any moment of the film: at a stop, on a flight between two stops,
// or low along the river. The flights are plain functions of their progress, so the
// preflight can walk exactly what the film will play.
import { createRiverPath, turnBetween } from "./night-map-river.js";
import { STOPS } from "./night-map-tour.js";

export const ORBIT_DEGREES = 7;
const ZOOM_MARGIN = 0.02;
const DIP = 0.5;
// How far off the straight line each flight wanders, as a share of its length.
const WANDER = [0.1, 0.08, 0.12, 0.09, 0.11, 0.08, 0.1];
const LOOKS = [
  { from: 0, to: 0.66 },
  { from: 0.34, to: 1 },
];
// A drone: as low over the water as the map allows, looking ahead along it, then it
// climbs and tilts up over the last part to show where it arrived.
const RIVER_PITCH = 54;
const RIVER_CLIMB_PITCH = 60;
const RIVER_ZOOM = 16.35;
// Banks into every bend, like a drone turning, in degrees per degree of turn ahead.
const RIVER_BANK = 0.45;
const RIVER_MAX_BANK = 16;

const clamp01 = (share) => Math.min(1, Math.max(0, share));
// One flick of a thumb: it starts softly, moves fast, then drifts to a stop.
const flick = (share) => 1 - (1 - clamp01(share) ** 1.5) ** 3;
const blend = (share) => {
  const t = clamp01(share);
  return t * t * (3 - 2 * t);
};
const previous = (i) => (i - 1 + STOPS.length) % STOPS.length;

export const createCameras = (frame, host) => {
  const rivers = STOPS.map(({ via }) => via && createRiverPath(via));
  const scaledZoom = (i) => STOPS[i].camera[frame.view()].zoom + Math.log2(frame.posterScale());
  // The stops and their flights share one whole zoom, so the framing stays comparable.
  const zoomInBand = (zoom) => {
    const band = Math.floor(scaledZoom(0));
    return Math.min(Math.max(band + ZOOM_MARGIN, zoom), band + 1 - ZOOM_MARGIN);
  };
  const stopCamera = (i, turned = 0) => {
    const { center, camera } = STOPS[i];
    const { pitch, bearing } = camera[frame.view()];
    return {
      center,
      pitch,
      bearing: bearing + turned,
      zoom: zoomInBand(scaledZoom(i)),
      padding: {
        top: Math.max(0, 2 * frame.pinY() - host.offsetHeight),
        left: 0,
        right: 0,
        bottom: Math.max(0, host.offsetHeight - 2 * frame.pinY()),
      },
    };
  };
  // A person moving the map: two overlapping flicks along a slightly curved line and a
  // pinch out on the way. It never fully stops, and it never swings back.
  const searchCamera = (i, progress) => {
    const before = stopCamera(previous(i), ORBIT_DEGREES);
    const after = stopCamera(i);
    const scale = Math.cos((after.center[1] * Math.PI) / 180);
    const dx = (after.center[0] - before.center[0]) * scale;
    const dy = after.center[1] - before.center[1];
    const side = (i % 2 ? 1 : -1) * WANDER[i % WANDER.length];
    const bend = [
      before.center[0] + (dx * 0.68 - dy * side) / scale,
      before.center[1] + dy * 0.68 + dx * side,
    ];
    const points = [before.center, bend, after.center];
    const center = LOOKS.reduce(
      (point, { from, to }, n) => {
        const share = flick((progress - from) / (to - from));
        return [
          point[0] + (points[n + 1][0] - points[n][0]) * share,
          point[1] + (points[n + 1][1] - points[n][1]) * share,
        ];
      },
      [...before.center],
    );
    const low = zoomInBand(Math.min(before.zoom, after.zoom) - DIP);
    // Pulls out early and spends the longer part closing in on the pin.
    const out = Math.sin(Math.PI * clamp01(progress) ** 0.8) ** 2;
    const base = before.zoom + (after.zoom - before.zoom) * flick((progress - 0.25) / 0.75);
    return {
      center,
      zoom: zoomInBand(base + (low - base) * out),
      pitch: before.pitch + (after.pitch - before.pitch) * flick((progress - 0.2) / 0.8),
      bearing: turnBetween(before.bearing, after.bearing, flick(progress)),
      padding: after.padding,
    };
  };
  const riverCamera = (i, progress) => {
    const before = stopCamera(previous(i), ORBIT_DEGREES);
    const after = stopCamera(i);
    const share = blend(progress);
    const heading = rivers[i].bearingAt(share);
    const ahead = rivers[i].bearingAt(Math.min(1, share + 0.06));
    const turn = ((ahead - heading + 540) % 360) - 180;
    const leave = blend(progress / 0.3);
    const climb = blend((progress - 0.5) / 0.42);
    const arrive = blend((progress - 0.72) / 0.28);
    const tilt = before.pitch + (RIVER_PITCH - before.pitch) * leave + (RIVER_CLIMB_PITCH - RIVER_PITCH) * climb;
    const bank = Math.max(-RIVER_MAX_BANK, Math.min(RIVER_MAX_BANK, turn * RIVER_BANK));
    return {
      center: rivers[i].pointAt(share),
      zoom: before.zoom + (RIVER_ZOOM - before.zoom) * leave + (after.zoom - RIVER_ZOOM) * climb,
      pitch: tilt + (after.pitch - tilt) * arrive,
      bearing: turnBetween(turnBetween(before.bearing, heading, leave), after.bearing, arrive),
      roll: bank * leave * (1 - climb),
      padding: after.padding,
    };
  };
  const hasRiver = (i) => Boolean(rivers[i]);
  const flightCamera = (i, progress) => (rivers[i] ? riverCamera : searchCamera)(i, progress);
  return { stopCamera, riverCamera, flightCamera, zoomInBand, hasRiver };
};
