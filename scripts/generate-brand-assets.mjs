#!/usr/bin/env node
import { copyFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const startMarker = "<!-- BRAND_MARK_START -->";
const endMarker = "<!-- BRAND_MARK_END -->";
const canonicalSvg = readFileSync(
  path.join(root, "website/public/brand-mark.svg"),
  "utf8",
);
const canonicalPath = canonicalSvg.match(/<path fill="#[0-9A-Fa-f]{6}" d="[^"]+"\/>/)?.[0];
if (!canonicalPath) throw new Error("The canonical brand path is missing.");

const replaceBetween = (relativePath, open, close, content) => {
  const target = path.join(root, relativePath);
  const source = readFileSync(target, "utf8");
  const start = source.indexOf(open);
  const end = source.indexOf(close);
  if (start < 0 || end < start) {
    throw new Error(`${relativePath} has no ${open} generation markers.`);
  }
  const indentation = source.slice(0, start).split("\n").at(-1) ?? "";
  const generated = `${open}\n${indentation}${content}\n${indentation}${close}`;
  const next = `${source.slice(0, start)}${generated}${source.slice(end + close.length)}`;
  if (next !== source) writeFileSync(target, next);
};

const inlineMark = (relativePath, fill) => {
  const mark = canonicalPath.replace(/fill="#[0-9A-Fa-f]{6}"/, `fill="${fill}"`);
  replaceBetween(relativePath, startMarker, endMarker, mark);
};

// At 16 px the counter of the B closes up, so the favicon paints an enlarged
// counter over the mark in the tile colour.
const inlineFaviconCounter = (relativePath, fill, scale) => {
  const counter = canonicalPath.match(/d="([^"]+)"/)[1].match(/M[^M]+/g)?.[1];
  if (!counter) throw new Error("The canonical brand path has no counter.");
  const numbers = counter.match(/-?\d*\.?\d+/g).map(Number);
  const ends = [];
  for (let index = 6; index < numbers.length; index += 6) {
    ends.push([numbers[index], numbers[index + 1]]);
  }
  const [x, y] = [0, 1].map(
    (axis) => ends.reduce((sum, point) => sum + point[axis], 0) / ends.length,
  );
  const transform = `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${scale}) translate(${(-x).toFixed(2)} ${(-y).toFixed(2)})`;
  replaceBetween(
    relativePath,
    "<!-- BRAND_COUNTER_START -->",
    "<!-- BRAND_COUNTER_END -->",
    `<path fill="${fill}" transform="${transform}" d="${counter}"/>`,
  );
};

for (const [target, fill] of [
  ["website/public/brand-icon.svg", "#E8E9FA"],
  ["website/public/brand-mark-inverse.svg", "#E8E9FA"],
  ["assets/brand/app-icon.svg", "#4A18AE"],
  ["assets/brand/notification-icon.svg", "#FFFFFF"],
  ["assets/brand/adaptive-foreground.svg", "#E8E9FA"],
  ["assets/brand/adaptive-monochrome.svg", "#000000"],
  ["assets/brand/favicon.svg", "#4A18AE"],
  ["assets/brand/splash-mark.svg", "#4A18AE"],
  ["assets/brand/splash-mark-inverse.svg", "#E8E9FA"],
  ["assets/brand/store-feature.svg", "#E8E9FA"],
]) {
  inlineMark(target, fill);
}
inlineMark("website/public/favicon.svg", "#E8E9FA");
inlineFaviconCounter("website/public/favicon.svg", "#4A18AE", 1.35);

const featureSvg = readFileSync(path.join(root, "assets/brand/store-feature.svg"), "utf8");
const featureBody = featureSvg.slice(featureSvg.indexOf(">") + 1, featureSvg.lastIndexOf("</svg>"));
writeFileSync(
  path.join(root, "assets/brand/share-card.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#2F3654" />
  <rect x="726.56" width="473.44" height="630" fill="#4A18AE" />
  <g transform="translate(0 22) scale(1.171875)">${featureBody}</g>
</svg>
`,
);

const render = ({ input, output, width, height, rgba = false }) => {
  const finalOutput = path.join(root, output);
  const rasterOutput = rgba ? `${finalOutput}.rgb.png` : finalOutput;
  const result = spawnSync(
    "rsvg-convert",
    [
      "--width",
      String(width),
      "--height",
      String(height),
      "--output",
      rasterOutput,
      path.join(root, input),
    ],
    { encoding: "utf8" },
  );
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || `Could not render ${input}`);
  }

  if (!rgba) return;
  const convert = spawnSync(
    "magick",
    [rasterOutput, "-define", "png:color-type=6", finalOutput],
    { encoding: "utf8" },
  );
  rmSync(rasterOutput, { force: true });
  if (convert.status !== 0) {
    throw new Error(convert.stderr || convert.stdout || `Could not convert ${output}`);
  }
};

for (const asset of [
  {
    input: "website/public/brand-mark.svg",
    output: "assets/brand-mark.png",
    width: 512,
    height: 512,
  },
  {
    input: "website/public/brand-icon.svg",
    output: "assets/icon.png",
    width: 1024,
    height: 1024,
  },
  {
    input: "website/public/brand-icon.svg",
    output: "assets/icon-ios.png",
    width: 1024,
    height: 1024,
  },
  {
    input: "assets/brand/splash-mark.svg",
    output: "assets/splash-icon.png",
    width: 1024,
    height: 1024,
  },
  {
    input: "assets/brand/splash-mark-inverse.svg",
    output: "assets/splash-icon-dark.png",
    width: 1024,
    height: 1024,
  },
  {
    input: "assets/brand/adaptive-background.svg",
    output: "assets/android-icon-background.png",
    width: 512,
    height: 512,
  },
  {
    input: "assets/brand/adaptive-foreground.svg",
    output: "assets/android-icon-foreground.png",
    width: 512,
    height: 512,
  },
  {
    input: "assets/brand/adaptive-monochrome.svg",
    output: "assets/android-icon-monochrome.png",
    width: 432,
    height: 432,
  },
  {
    input: "website/public/brand-icon.svg",
    output: "assets/store-icon-512x512.png",
    width: 512,
    height: 512,
    rgba: true,
  },
  {
    input: "assets/brand/store-feature.svg",
    output: "assets/store-feature-1024x500.png",
    width: 1024,
    height: 500,
  },
  {
    input: "assets/brand/share-card.svg",
    output: "webapp/public/share-card.png",
    width: 1200,
    height: 630,
  },
  {
    input: "assets/brand/notification-icon.svg",
    output: "assets/notification-icon.png",
    width: 96,
    height: 96,
  },
  ...[180, 192, 512].map((size) => ({
    input: "website/public/brand-icon.svg",
    output: `webapp/public/icon-${size}.png`,
    width: size,
    height: size,
  })),
]) {
  render(asset);
}

for (const [source, target] of [
  ["website/public/brand-icon.svg", "webapp/public/brand-icon.svg"],
  ["website/public/favicon.svg", "webapp/public/favicon.svg"],
  ["assets/brand-mark.png", "webapp/public/brand-mark.png"],
]) {
  copyFileSync(path.join(root, source), path.join(root, target));
}

console.log("Generated Bespotted brand raster assets.");
