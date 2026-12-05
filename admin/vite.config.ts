import { defineConfig, loadEnv } from "vite";
import path from "node:path";
import react from "@vitejs/plugin-react";

import { clerkBoot, precompress, stripWorkerSourceMap } from "./scripts/buildPlugins.ts";
import { checkAdminReleaseEnv } from "./scripts/releaseEnv.ts";

const sharedRoot = path.resolve(import.meta.dirname, "../src");

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, import.meta.dirname, ""), ...process.env };
  if (env.BESPOTTED_ADMIN_RELEASE === "1") checkAdminReleaseEnv(env);
  // Production serves /api/ and /uploads/ from the panel's own origin; the dev
  // server proxies them the same way, so the backend needs no CORS entry.
  const apiTarget = env.ADMIN_DEV_API_TARGET || "http://127.0.0.1:8787";
  return {
    base: env.ADMIN_BASE_PATH || "/",
    plugins: [react(), clerkBoot(env.VITE_CLERK_PUBLISHABLE_KEY), stripWorkerSourceMap(), precompress()],
    resolve: {
      dedupe: ["react", "react-dom", "@tanstack/react-query", "@tanstack/query-core"],
      alias: [{ find: "@shared", replacement: sharedRoot }],
    },
    server: {
      port: Number(env.ADMIN_DEV_PORT || 5180),
      proxy: {
        "/api": { target: apiTarget, changeOrigin: true },
        "/uploads": { target: apiTarget, changeOrigin: true },
      },
    },
    preview: { port: Number(env.ADMIN_DEV_PORT || 5180) },
  };
});
