import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { brotliCompress, constants, gzip } from "node:zlib";
import { promisify } from "node:util";

import type { Plugin } from "vite";

import { clerkBootTags } from "./clerkBoot.ts";

const gzipAsync = promisify(gzip);
const brotliAsync = promisify(brotliCompress);

export function clerkBoot(publishableKey: string | undefined): Plugin {
  return {
    name: "bespotted-admin-clerk-boot",
    transformIndexHtml: (html) => html.replace("<!-- clerk-boot -->", clerkBootTags(publishableKey)),
  };
}

// maplibre-gl ships its worker with a source map comment for a file the build
// does not copy, so every load with DevTools open asked for it and got a 404.
export function stripWorkerSourceMap(): Plugin {
  return {
    name: "bespotted-admin-worker-source-map",
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== "asset" || !/maplibre-gl-worker.*\.mjs$/.test(file.fileName)) continue;
        const source = typeof file.source === "string" ? file.source : new TextDecoder().decode(file.source);
        file.source = source.replace(/\n\/\/# sourceMappingURL=\S+\s*$/, "\n");
      }
    },
  };
}

const COMPRESSIBLE = /\.(html|js|mjs|css|svg|json|txt)$/;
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

// Writes .gz and .br next to each text file, so nginx can send them with
// gzip_static and brotli_static instead of compressing on every request.
export function precompress(): Plugin {
  let outDir = "dist";
  return {
    name: "bespotted-admin-precompress",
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
