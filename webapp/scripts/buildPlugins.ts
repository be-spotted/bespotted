import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { brotliCompress, constants, gzip } from "node:zlib";
import { promisify } from "node:util";

import type { Plugin } from "vite";

const gzipAsync = promisify(gzip);
const brotliAsync = promisify(brotliCompress);

// MapLibre, its worker and the map layer load after the app script, which no
// longer waits for them. The page lists them in a meta tag and
// public/boot-preload.js starts them once the stylesheet is in, so they never
// take bandwidth from the first paint yet arrive before the app asks for them.
export function preloadMapChunks(): Plugin {
  return {
    name: "bespotted-preload-map-chunks",
    transformIndexHtml: {
      order: "post",
      handler: (_html, { bundle }) => {
        const files = Object.values(bundle ?? {});
        const layer = files.find(
          (file) => file.type === "chunk" && file.isDynamicEntry && /MapLayerSection\.tsx$/.test(file.facadeModuleId ?? ""),
        );
        const entryImports = new Set(
          files.flatMap((file) => (file.type === "chunk" && file.isEntry ? [file.fileName, ...file.imports] : [])),
        );
        const scripts = layer && layer.type === "chunk" ? [layer.fileName, ...layer.imports] : [];
        const worker = files.filter((file) => /maplibre-gl-worker.*\.mjs$/.test(file.fileName)).map((file) => file.fileName);
        const hrefs = [...new Set([...scripts, ...worker])].filter((file) => !entryImports.has(file)).map((file) => `/${file}`);
        return hrefs.length
          ? [{ tag: "meta", attrs: { name: "bespotted-map-preload", content: hrefs.join(" ") }, injectTo: "head" as const }]
          : [];
      },
    },
  };
}

// Every file of the release, for the service worker's shell set
// (public/sw-shell.js): a cached release must never need a file the server
// has dropped since. BESPOTTED_SHELL_CACHE=off ships the kill switch: every
// worker that sees the document drops its shell caches and uses the network.
export function shellManifest(shellCache: string | undefined): Plugin {
  return {
    name: "bespotted-shell-manifest",
    transformIndexHtml: {
      order: "post",
      handler: (_html, { bundle }) => {
        if (shellCache === "off") {
          return [{ tag: "meta", attrs: { name: "bespotted-shell-cache", content: "off" }, injectTo: "head" as const }];
        }
        const files = Object.keys(bundle ?? {})
          .filter((file) => file.startsWith("assets/") && !file.endsWith(".map"))
          .map((file) => `/${file}`)
          .sort();
        return files.length
          ? [{ tag: "meta", attrs: { name: "bespotted-shell-assets", content: files.join(" ") }, injectTo: "head" as const }]
          : [];
      },
    },
  };
}

const COMPRESSIBLE = /\.(html|js|mjs|css|svg|json|webmanifest|txt)$/;
const MIN_BYTES = 1024;

async function filesUnder(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const file = path.join(dir, entry.name);
      return entry.isDirectory() ? filesUnder(file) : Promise.resolve([file]);
    }),
  );
  return nested.flat();
}

// Writes .br and .gz next to each text file, so the web server can send them
// as they are (brotli_static, gzip_static): smaller than what Cloudflare
// compresses on the fly, and no compression work per request.
export function precompress(): Plugin {
  let outDir = "dist";
  return {
    name: "bespotted-precompress",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    async writeBundle() {
      const files = (await filesUnder(outDir)).filter((file) => COMPRESSIBLE.test(file));
      await Promise.all(
        files.map(async (file) => {
          const data = await readFile(file);
          if (data.length < MIN_BYTES) return;
          const [gz, br] = await Promise.all([
            gzipAsync(data, { level: 9 }),
            brotliAsync(data, {
              params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: data.length },
            }),
          ]);
          await Promise.all([writeFile(`${file}.gz`, gz), writeFile(`${file}.br`, br)]);
        }),
      );
    },
  };
}
