// Builds the web app and reports what each chunk holds: brotli size per chunk
// and the share of each source area inside it. Run from webapp/:
//   node scripts/perf/bundleReport.mjs [outFile.json]
import { writeFileSync } from "node:fs";
import path from "node:path";
import { brotliCompressSync, constants } from "node:zlib";
import { build } from "vite";

const webRoot = path.resolve(import.meta.dirname, "../..");
const repoRoot = path.resolve(webRoot, "..");

function area(id) {
  const file = id.replace(/^\0/, "").split("?")[0];
  const nodeModules = file.lastIndexOf("node_modules/");
  if (nodeModules >= 0) {
    const parts = file.slice(nodeModules + 13).split("/");
    return `npm:${parts[0].startsWith("@") ? `${parts[0]}/${parts[1]}` : parts[0]}`;
  }
  const relative = path.relative(repoRoot, file);
  if (relative.startsWith("..")) return "other";
  const parts = relative.split(path.sep);
  return parts.slice(0, Math.min(parts.length - 1, parts[0] === "webapp" ? 4 : 3)).join("/");
}

const brotli = (code) =>
  brotliCompressSync(Buffer.from(code), { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length;

const chunks = [];
const reporter = {
  name: "bespotted-bundle-report",
  generateBundle(_options, bundle) {
    for (const file of Object.values(bundle)) {
      if (file.type !== "chunk") continue;
      const areas = {};
      let rendered = 0;
      for (const [id, info] of Object.entries(file.modules)) {
        const key = area(id);
        areas[key] = (areas[key] ?? 0) + info.renderedLength;
        rendered += info.renderedLength;
      }
      const minified = Buffer.byteLength(file.code);
      const compressed = brotli(file.code);
      chunks.push({
        file: file.fileName,
        entry: file.isEntry,
        dynamic: file.isDynamicEntry,
        imports: file.imports,
        dynamicImports: file.dynamicImports,
        minifiedKb: Math.round(minified / 1024),
        brotliKb: Math.round(compressed / 1024),
        areas: Object.entries(areas)
          .map(([name, size]) => ({ name, brotliKb: Math.round(((size / Math.max(rendered, 1)) * compressed) / 1024) }))
          .filter((item) => item.brotliKb > 0)
          .sort((a, b) => b.brotliKb - a.brotliKb),
      });
    }
  },
};

await build({ root: webRoot, logLevel: "warn", plugins: [reporter], build: { write: false } });
chunks.sort((a, b) => b.brotliKb - a.brotliKb);
for (const chunk of chunks) {
  console.log(`${chunk.file}  ${chunk.brotliKb} kB br (${chunk.minifiedKb} kB min)${chunk.entry ? " entry" : ""}${chunk.dynamic ? " lazy" : ""}`);
  for (const item of chunk.areas.slice(0, 25)) console.log(`  ${String(item.brotliKb).padStart(4)} kB  ${item.name}`);
}
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(chunks, null, 1));
