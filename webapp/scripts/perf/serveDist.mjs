// Serves a web build the way production does (nginx behind Cloudflare): the
// app shell falls back to index.html, the same Cache-Control values, and text
// compressed on the fly. Lets boot.mjs compare two builds under equal terms:
//   node scripts/perf/serveDist.mjs <distDir> <port>
// With SERVE_TLS_KEY and SERVE_TLS_CERT it serves HTTPS, so Chromium can map
// app.be-spotted.org to it (--host-resolver-rules) and run the service worker
// on the real origin; see docs/PERFORMANCE.md.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createServer as createTlsServer } from "node:https";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const [, , distArg, portArg = "4180"] = process.argv;
const dist = path.resolve(distArg ?? "dist");
const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2",
};
const TEXT = new Set([".html", ".js", ".mjs", ".css", ".json", ".webmanifest", ".svg"]);
// Cloudflare compresses on the fly at a quality close to brotli 4. Chromium
// offers brotli only over HTTPS, so plain local requests get gzip, whose
// sizes are within a few percent of what Cloudflare sends.
const QUALITY = 4;
const compressed = new Map();

async function resolveFile(urlPath) {
  const clean = path.normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, "");
  const file = path.join(dist, clean);
  if (file.startsWith(dist)) {
    const info = await stat(file).catch(() => null);
    if (info?.isFile()) return { file, info };
  }
  const index = path.join(dist, "index.html");
  return { file: index, info: await stat(index) };
}

function cacheControl(urlPath, file) {
  if (urlPath.startsWith("/assets/")) return "public, max-age=31536000, immutable";
  if (file.endsWith("index.html") || file.endsWith(".webmanifest") || file.endsWith("sw.js")) return "no-cache";
  return "max-age=14400";
}

const tls = process.env.SERVE_TLS_KEY && process.env.SERVE_TLS_CERT
  ? { key: readFileSync(process.env.SERVE_TLS_KEY), cert: readFileSync(process.env.SERVE_TLS_CERT) }
  : null;
const handler = async (req, res) => {
  try {
    const urlPath = new URL(req.url ?? "/", "http://local").pathname;
    const { file, info } = await resolveFile(urlPath);
    const ext = path.extname(file);
    const modified = info.mtime.toUTCString();
    const headers = { "Content-Type": TYPES[ext] ?? "application/octet-stream", "Cache-Control": cacheControl(urlPath, file), "Last-Modified": modified, "Access-Control-Allow-Origin": "*" };
    if (req.headers["if-modified-since"] === modified) {
      res.writeHead(304, headers).end();
      return;
    }
    let body = await readFile(file);
    const accepted = String(req.headers["accept-encoding"] ?? "");
    const encoding = /\bbr\b/.test(accepted) ? "br" : /\bgzip\b/.test(accepted) ? "gzip" : null;
    if (TEXT.has(ext) && encoding) {
      const key = `${file}:${info.mtimeMs}:${encoding}`;
      if (!compressed.has(key)) {
        compressed.set(key, encoding === "br" ? brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: QUALITY } }) : gzipSync(body, { level: 6 }));
      }
      body = compressed.get(key);
      headers["Content-Encoding"] = encoding;
      headers.Vary = "Accept-Encoding";
    }
    res.writeHead(200, headers).end(body);
  } catch (error) {
    res.writeHead(500).end(String(error));
  }
};
(tls ? createTlsServer(tls, handler) : createServer(handler)).listen(Number(portArg), "127.0.0.1", () =>
  console.log(`serving ${dist} on ${tls ? "https" : "http"}://127.0.0.1:${portArg}`),
);
