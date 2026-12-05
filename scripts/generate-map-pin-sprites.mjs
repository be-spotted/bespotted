#!/usr/bin/env node
// Draws the mobile map's pins from the numbers in src/features/map/spotPin.ts, the
// same drawing the web app makes on a canvas. Native map layers can only show
// images, so every look is a file. Needs rsvg-convert and the Inter font.
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

register("../tests/support/ts-extension-loader.mjs", import.meta.url);
const {
  HUB_PIN,
  PIN_PICTURE_RADIUS,
  SPOT_PIN,
  SPOT_PIN_COLORS: COLOR,
  SPOT_PIN_LIFE_STEPS,
  spotPinBadgeLabels,
  spotPinFrameName,
  spotPinImageName,
} = await import("../src/features/map/spotPin.ts");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(root, "assets/map-pins");
const INDEX = join(root, "src/features/map/view/spotPinSprites.ts");
const SCALE = 3;
const { WIDTH, HEIGHT, TIP, MIDDLE, DISK, RING, RING_WIDTH, FACE, BADGE, BADGE_EDGE, BADGE_X, BADGE_Y } = SPOT_PIN;
const X = WIDTH / 2;
const Y = TIP - MIDDLE;
const FONT = "Inter, sans-serif";
const INCOGNITO =
  "M17.06 13C15.2 13 13.64 14.33 13.24 16.1C12.29 15.69 11.42 15.8 10.76 16.09C10.35 14.31 8.79 13 6.94 13C4.77 13 3 14.79 3 17C3 19.21 4.77 21 6.94 21C9 21 10.68 19.38 10.84 17.32C11.18 17.08 12.07 16.63 13.16 17.34C13.34 19.39 15 21 17.06 21C19.23 21 21 19.21 21 17C21 14.79 19.23 13 17.06 13M6.94 19.86C5.38 19.86 4.13 18.58 4.13 17S5.39 14.14 6.94 14.14C8.5 14.14 9.75 15.42 9.75 17S8.5 19.86 6.94 19.86M17.06 19.86C15.5 19.86 14.25 18.58 14.25 17S15.5 14.14 17.06 14.14C18.62 14.14 19.88 15.42 19.88 17S18.61 19.86 17.06 19.86M22 10.5H2V12H22V10.5M15.53 2.63C15.31 2.14 14.75 1.88 14.22 2.05L12 2.79L9.77 2.05L9.72 2.04C9.19 1.89 8.63 2.17 8.43 2.68L6 9H18L15.56 2.68L15.53 2.63Z";

const svg = (body, width = WIDTH, height = HEIGHT) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width * SCALE}" height="${height * SCALE}" viewBox="0 0 ${width} ${height}">
<defs><filter id="shadow" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="#000" flood-opacity="0.65"/></filter></defs>${body}</svg>`;

const ring = (life, color) => {
  if (life <= 0) return "";
  if (life >= 100) return `<circle cx="${X}" cy="${Y}" r="${RING}" fill="none" stroke="${color}" stroke-width="${RING_WIDTH}"/>`;
  const angle = (life / 100) * Math.PI * 2 - Math.PI / 2;
  const endX = (X + RING * Math.cos(angle)).toFixed(3);
  const endY = (Y + RING * Math.sin(angle)).toFixed(3);
  return `<path d="M${X} ${Y - RING}A${RING} ${RING} 0 ${life > 50 ? 1 : 0} 1 ${endX} ${endY}" fill="none" stroke="${color}" stroke-width="${RING_WIDTH}" stroke-linecap="round"/>`;
};

const FACES = {
  initial: () => `<circle cx="${X}" cy="${Y}" r="${FACE}" fill="${COLOR.person}"/>`,
  time: () => `<circle cx="${X}" cy="${Y}" r="${FACE}" fill="${COLOR.time}"/>`,
  anonymous: () =>
    `<circle cx="${X}" cy="${Y}" r="${FACE}" fill="${COLOR.anonymous}"/><path transform="translate(${X - 13.5} ${Y - 13.5}) scale(1.125)" fill="${COLOR.anonymousIcon}" d="${INCOGNITO}"/>`,
};

// The dark map's disk, and on the light map a white disk with a 20% black
// track (webapp spotPinImages.ts LIGHT_DISK).
const TONES = {
  dark: { disk: COLOR.disk, track: "#fff", trackOpacity: 0.16 },
  light: { disk: "#ffffff", track: "#000", trackOpacity: 0.2 },
};

const pin = (kind, face, life, tone) => {
  const color = kind === "meetup" ? COLOR.meetup : COLOR.post;
  return svg(`<g filter="url(#shadow)"><path fill="${color}" d="M${X - 6} ${Y + DISK - 4}L${X + 6} ${Y + DISK - 4}L${X} ${TIP}Z"/><circle cx="${X}" cy="${Y}" r="${DISK}" fill="${tone.disk}"/></g>
<circle cx="${X}" cy="${Y}" r="${RING}" fill="none" stroke="${tone.track}" stroke-opacity="${tone.trackOpacity}" stroke-width="${RING_WIDTH}"/>${ring(life, color)}${FACES[face]()}`);
};

// The same pin with a round hole where the face is, drawn over a picture.
const frame = (kind, life, tone) => {
  const color = kind === "meetup" ? COLOR.meetup : COLOR.post;
  return svg(`<defs><mask id="hole" maskUnits="userSpaceOnUse" x="0" y="0" width="${WIDTH}" height="${HEIGHT}"><rect width="${WIDTH}" height="${HEIGHT}" fill="#fff"/><circle cx="${X}" cy="${Y}" r="${PIN_PICTURE_RADIUS}" fill="#000"/></mask></defs>
<g mask="url(#hole)"><g filter="url(#shadow)"><path fill="${color}" d="M${X - 6} ${Y + DISK - 4}L${X + 6} ${Y + DISK - 4}L${X} ${TIP}Z"/><circle cx="${X}" cy="${Y}" r="${DISK}" fill="${tone.disk}"/></g>
<circle cx="${X}" cy="${Y}" r="${RING}" fill="none" stroke="${tone.track}" stroke-opacity="${tone.trackOpacity}" stroke-width="${RING_WIDTH}"/>${ring(life, color)}</g>`);
};

const hub = () => {
  const { SIZE, GAP, RADIUS, EDGE } = HUB_PIN;
  const left = X - SIZE / 2;
  const top = TIP - GAP - SIZE;
  return svg(`<g filter="url(#shadow)"><path fill="${COLOR.hubEdge}" d="M${X - 6} ${top + SIZE - 1}L${X + 6} ${top + SIZE - 1}L${X} ${TIP}Z"/><rect x="${left}" y="${top}" width="${SIZE}" height="${SIZE}" rx="${RADIUS}" fill="${COLOR.hubEdge}"/></g>
<rect x="${left + EDGE}" y="${top + EDGE}" width="${SIZE - EDGE * 2}" height="${SIZE - EDGE * 2}" rx="${RADIUS - EDGE}" fill="${COLOR.hub}"/>`);
};

const badge = (label, tone) => {
  const size = BADGE_EDGE * 2;
  return svg(
    `<circle cx="${BADGE_EDGE}" cy="${BADGE_EDGE}" r="${BADGE_EDGE}" fill="${tone.disk}"/><circle cx="${BADGE_EDGE}" cy="${BADGE_EDGE}" r="${BADGE}" fill="${COLOR.badge}"/><text x="${BADGE_EDGE}" y="${BADGE_EDGE + 3.7}" text-anchor="middle" font-family="${FONT}" font-weight="600" font-size="10.5" fill="${COLOR.onBadge}">${label}</text>`,
    size,
    size,
  );
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "light"), { recursive: true });
const names = { dark: [], light: [] };
const write = (name, source, folder = "dark") => {
  names[folder].push(name);
  const file = folder === "light" ? join(OUT, "light", `${name}@3x.png`) : join(OUT, `${name}@3x.png`);
  const png = spawnSync("rsvg-convert", ["-o", file], { input: source });
  if (png.status !== 0) throw new Error(`rsvg-convert failed for ${name}: ${png.stderr}`);
};

for (const [folder, tone] of Object.entries(TONES)) {
  for (const [kind, faces] of [["post", ["initial", "anonymous"]], ["meetup", ["time", "initial", "anonymous"]]]) {
    for (const face of faces) {
      for (const life of SPOT_PIN_LIFE_STEPS) write(spotPinImageName(kind, face, life), pin(kind, face, life, tone), folder);
    }
  }
  for (const kind of ["post", "meetup"]) {
    for (const life of SPOT_PIN_LIFE_STEPS) write(spotPinFrameName(kind, life), frame(kind, life, tone), folder);
  }
  for (const [name, label] of spotPinBadgeLabels()) write(name, badge(label, tone), folder);
}
write("spot-hub", hub());

const entries = (folder) =>
  names[folder]
    .map((name) => `  "${name}": require("../../../../assets/map-pins/${folder === "light" ? "light/" : ""}${name}.png"),`)
    .join("\n");
writeFileSync(INDEX, `// Generated by scripts/generate-map-pin-sprites.mjs.
export const SPOT_PIN_SPRITES = {
${entries("dark")}
} as const;

// The light map's pins under the same names: a white disk with a dark track.
export const SPOT_PIN_SPRITES_LIGHT: Record<keyof typeof SPOT_PIN_SPRITES, number> = {
  ...SPOT_PIN_SPRITES,
${entries("light")}
};
`);
console.log(`${names.dark.length + names.light.length} sprites`);
