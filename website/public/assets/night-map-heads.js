// A pin as an image the map draws: a head on a stem, with who or what it is, how much
// of its life the post has left and its replies. A short post also gets a note.
import { PIN } from "./night-map-frame.js";
import { STOPS } from "./night-map-tour.js";

const SCALE = 2;
const { WIDTH, HEIGHT, TIP, MIDDLE, DISK, RING, RING_WIDTH, FACE } = PIN;
const CENTER = { x: WIDTH / 2, y: TIP - MIDDLE };
const FONT = '"Inter Variable", system-ui, sans-serif';
const COLOR = { meetup: "#F2B866", post: "#B39FEF" };
const MASK = new Path2D("M17.06 13C15.2 13 13.64 14.33 13.24 16.1C12.29 15.69 11.42 15.8 10.76 16.09C10.35 14.31 8.79 13 6.94 13C4.77 13 3 14.79 3 17C3 19.21 4.77 21 6.94 21C9 21 10.68 19.38 10.84 17.32C11.18 17.08 12.07 16.63 13.16 17.34C13.34 19.39 15 21 17.06 21C19.23 21 21 19.21 21 17C21 14.79 19.23 13 17.06 13M6.94 19.86C5.38 19.86 4.13 18.58 4.13 17S5.39 14.14 6.94 14.14C8.5 14.14 9.75 15.42 9.75 17S8.5 19.86 6.94 19.86M17.06 19.86C15.5 19.86 14.25 18.58 14.25 17S15.5 14.14 17.06 14.14C18.62 14.14 19.88 15.42 19.88 17S18.61 19.86 17.06 19.86M22 10.5H2V12H22V10.5M15.53 2.63C15.31 2.14 14.75 1.88 14.22 2.05L12 2.79L9.77 2.05L9.72 2.04C9.19 1.89 8.63 2.17 8.43 2.68L6 9H18L15.56 2.68L15.53 2.63Z");
const NOTE_HEIGHT = 26;
const NOTE_PADDING = 12;
const NOTE_TAIL = 4;
const NOTE_MARGIN = 6;
const HUB_SIZE = 46;
const HUB_GAP = 8;

export const HEAD_ANCHOR_OFFSET = HEIGHT - TIP;
export const NOTE_ANCHOR_OFFSET = NOTE_MARGIN - (TIP - CENTER.y + DISK + 7);
const NOTE_LIFT = -NOTE_ANCHOR_OFFSET;

// The poster is a frame of the film, so every device draws these letters in one font.
export const loadHeadFont = () =>
  Promise.all(["500 13px", "600 16px", "700 11.5px", "700 19px", "600 10.5px"].map((font) => document.fonts.load(`${font} "Inter Variable"`, "aą")));

const canvasOf = (width, height) => {
  const canvas = document.createElement("canvas");
  canvas.width = width * SCALE;
  canvas.height = height * SCALE;
  const ctx = canvas.getContext("2d");
  ctx.scale(SCALE, SCALE);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  return { canvas, ctx };
};
const circle = (ctx, radius) => {
  ctx.beginPath();
  ctx.arc(CENTER.x, CENTER.y, radius, 0, Math.PI * 2);
};

const drawFace = (ctx, face, color) => {
  ctx.save();
  circle(ctx, FACE);
  ctx.clip();
  const left = CENTER.x - FACE;
  const top = CENTER.y - FACE;
  const size = FACE * 2;
  if (face.includes(":")) {
    ctx.fillStyle = "#1D1D1F";
    ctx.fillRect(left, top, size, size);
    ctx.fillStyle = color;
    ctx.font = `700 11.5px ${FONT}`;
    ctx.fillText(face, CENTER.x, CENTER.y + 0.5);
  } else if (face === "anon") {
    ctx.fillStyle = "#2C2C2E";
    ctx.fillRect(left, top, size, size);
    ctx.translate(CENTER.x - 13.5, CENTER.y - 13.5);
    ctx.scale(1.125, 1.125);
    ctx.fillStyle = "#E5E5EA";
    ctx.fill(MASK);
  } else {
    ctx.fillStyle = "#5B2BD0";
    ctx.fillRect(left, top, size, size);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `600 16px ${FONT}`;
    ctx.fillText(face, CENTER.x, CENTER.y + 0.5);
  }
  ctx.restore();
};

const photos = new Map();
export const loadHubPhotos = () =>
  Promise.all(
    STOPS.filter(({ head }) => head.photo).map(async ({ head: { photo } }) => {
      const image = new Image();
      image.src = photo;
      await image.decode();
      photos.set(photo, image);
    }),
  );

// A hub is a square: its photo with a count on the corner, or only the count.
const drawHub = ({ photo, count }) => {
  const { canvas, ctx } = canvasOf(WIDTH, HEIGHT);
  const left = CENTER.x - HUB_SIZE / 2;
  const top = TIP - HUB_GAP - HUB_SIZE;
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
  ctx.shadowBlur = 5 * SCALE;
  ctx.shadowOffsetY = 2 * SCALE;
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.moveTo(CENTER.x - 6, top + HUB_SIZE - 1);
  ctx.lineTo(CENTER.x + 6, top + HUB_SIZE - 1);
  ctx.lineTo(CENTER.x, TIP);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(left, top, HUB_SIZE, HUB_SIZE, 11);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(left + 2, top + 2, HUB_SIZE - 4, HUB_SIZE - 4, 9);
  ctx.clip();
  const image = photos.get(photo);
  if (image) {
    ctx.drawImage(image, left + 2, top + 2, HUB_SIZE - 4, HUB_SIZE - 4);
  } else {
    ctx.fillStyle = "#5B2BD0";
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `700 19px ${FONT}`;
    ctx.fillText(String(count), CENTER.x, top + HUB_SIZE / 2 + 1);
  }
  ctx.restore();
  if (image) {
    ctx.beginPath();
    ctx.arc(left + HUB_SIZE - 3, top + 4, 9, 0, Math.PI * 2);
    ctx.fillStyle = "#5B2BD0";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#FFFFFF";
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `600 10.5px ${FONT}`;
    ctx.fillText(String(count), left + HUB_SIZE - 3, top + 4.5);
  }
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
};

export const drawHead = ({ kind, face, life, replies, photo, count }) => {
  if (count) return drawHub({ photo, count });
  const { canvas, ctx } = canvasOf(WIDTH, HEIGHT);
  const color = COLOR[kind];
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
  ctx.shadowBlur = 5 * SCALE;
  ctx.shadowOffsetY = 2 * SCALE;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(CENTER.x - 6, CENTER.y + DISK - 4);
  ctx.lineTo(CENTER.x + 6, CENTER.y + DISK - 4);
  ctx.lineTo(CENTER.x, TIP);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#111114";
  circle(ctx, DISK);
  ctx.fill();
  ctx.restore();

  ctx.lineWidth = RING_WIDTH;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  circle(ctx, RING);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(CENTER.x, CENTER.y, RING, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * life) / 100);
  ctx.stroke();
  drawFace(ctx, face, color);

  if (replies) {
    const x = CENTER.x + 21;
    const y = CENTER.y - 21;
    ctx.fillStyle = "#111114";
    ctx.beginPath();
    ctx.arc(x, y, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1D1D1F";
    ctx.font = `600 10.5px ${FONT}`;
    ctx.fillText(String(replies), x, y + 0.5);
  }
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
};

// Returns the image and the box of the note above the tip, at scale 1.
export const drawNote = (text) => {
  const font = `500 13px ${FONT}`;
  const { ctx: probe } = canvasOf(1, 1);
  probe.font = font;
  const width = Math.ceil(probe.measureText(text).width) + NOTE_PADDING * 2 + NOTE_MARGIN * 2;
  const height = NOTE_HEIGHT + NOTE_TAIL + NOTE_MARGIN * 2;
  const { canvas, ctx } = canvasOf(width, height);
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 5 * SCALE;
  ctx.shadowOffsetY = 2 * SCALE;
  ctx.fillStyle = "#F5F5F7";
  ctx.beginPath();
  ctx.roundRect(NOTE_MARGIN, NOTE_MARGIN, width - NOTE_MARGIN * 2, NOTE_HEIGHT, NOTE_HEIGHT / 2);
  ctx.moveTo(width / 2 - NOTE_TAIL, NOTE_MARGIN + NOTE_HEIGHT - 1);
  ctx.lineTo(width / 2 + NOTE_TAIL, NOTE_MARGIN + NOTE_HEIGHT - 1);
  ctx.lineTo(width / 2, NOTE_MARGIN + NOTE_HEIGHT + NOTE_TAIL);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "#1D1D1F";
  ctx.font = font;
  ctx.fillText(text, width / 2, NOTE_MARGIN + NOTE_HEIGHT / 2 + 0.5);
  return {
    image: ctx.getImageData(0, 0, canvas.width, canvas.height),
    box: { halfWidth: width / 2 - NOTE_MARGIN, top: NOTE_LIFT + NOTE_HEIGHT + NOTE_TAIL, bottom: NOTE_LIFT },
  };
};

export const HEAD_PIXEL_RATIO = SCALE;
