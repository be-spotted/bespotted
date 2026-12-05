import { defineConfig, loadEnv, type Plugin } from "vite";
import path from "node:path";
import react from "@vitejs/plugin-react";

import { precompress, preloadMapChunks, shellManifest } from "./scripts/buildPlugins.ts";
import { bootTags } from "./scripts/clerkBoot.ts";
import { checkReleaseEnv } from "./scripts/releaseEnv.ts";

const sharedRoot = path.resolve(import.meta.dirname, "../src");
const shim = (name: string) => path.resolve(import.meta.dirname, "./shims", name);

// Shared RN modules import these two files relatively. They depend on Expo
// runtime APIs, so the web build swaps in web modules with the same exports.
const sharedOverrides: Record<string, string> = {
  [path.join(sharedRoot, "i18n/defaultAppLanguage")]: path.resolve(
    import.meta.dirname,
    "./src/i18n/defaultAppLanguage.ts",
  ),
  [path.join(sharedRoot, "lib/config")]: path.resolve(
    import.meta.dirname,
    "./src/lib/config.ts",
  ),
  [path.join(sharedRoot, "lib/media")]: path.resolve(
    import.meta.dirname,
    "./src/lib/media.ts",
  ),
};

const sharedModuleOverrides = (): Plugin => ({
  name: "bespotted-shared-overrides",
  enforce: "pre",
  resolveId(source, importer) {
    if (!importer || !source.startsWith(".")) return null;
    const resolved = path.resolve(path.dirname(importer), source).replace(/\.tsx?$/, "");
    return sharedOverrides[resolved] ?? null;
  },
});

const earlyBoot = (env: Record<string, string | undefined>): Plugin => ({
  name: "bespotted-early-boot",
  transformIndexHtml: (html) =>
    html.replace(
      "<!-- early-boot -->",
      bootTags({ publishableKey: env.VITE_CLERK_PUBLISHABLE_KEY, apiUrl: env.VITE_API_URL }),
    ),
});

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, import.meta.dirname, "VITE_"), ...process.env };
  if (process.env.BESPOTTED_WEB_RELEASE === "1") checkReleaseEnv(env);
  return {
  plugins: [sharedModuleOverrides(), react(), preloadMapChunks(), shellManifest(env.BESPOTTED_SHELL_CACHE), earlyBoot(env), precompress()],
  resolve: {
    // Shared files under ../src would otherwise pick up the app's own React
    // copy, and two Reacts (or two query clients) in one bundle break every hook.
    dedupe: ["react", "react-dom", "@tanstack/react-query", "@tanstack/query-core"],
    alias: [
      { find: "@shared", replacement: sharedRoot },
      { find: /^expo-image-picker$/, replacement: shim("expo-image-picker.ts") },
      { find: /^expo-constants$/, replacement: shim("expo-constants.ts") },
      { find: /^react-native$/, replacement: shim("react-native.ts") },
      {
        find: /^@react-native-async-storage\/async-storage$/,
        replacement: shim("async-storage.ts"),
      },
    ],
  },
  // maplibre-gl 6 starts its worker from a sibling file, which the dev
  // dependency optimizer does not copy.
  optimizeDeps: { exclude: ["maplibre-gl"] },
  build: {
    // Libraries that rarely change get their own files, so returning visitors
    // keep them cached after an app-only deploy. maplibre-gl is one large
    // library that cannot shrink further.
    chunkSizeWarningLimit: 1100,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // First: groups also pull in their dependencies, so clerk would
            // otherwise absorb react.
            { name: "react", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: "clerk", test: /node_modules[\\/]@clerk[\\/]/ },
            { name: "maplibre", test: /node_modules[\\/]maplibre-gl[\\/].*\.m?js$/ },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
  },
  };
});
