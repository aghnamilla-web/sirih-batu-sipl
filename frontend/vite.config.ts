/// <reference types="vitest" />
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

// API_BASE_URL comes from the root .env (see .env.example). It is exposed to
// the client as import.meta.env.VITE_API_BASE_URL.
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, fileURLToPath(new URL("..", import.meta.url)), ""), ...process.env };
  const apiBase = env.VITE_API_BASE_URL ?? env.API_BASE_URL ?? "http://localhost:8000";

  return {
    plugins: [react()],
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    define: { "import.meta.env.VITE_API_BASE_URL": JSON.stringify(apiBase) },
    server: { port: 5173, strictPort: true },
    preview: { port: 4173 },
    build: {
      target: "es2020",
      sourcemap: false,
      rollupOptions: {
        output: {
          // MapLibre and Recharts stay out of the entry chunk (Phase 3 acceptance check).
          manualChunks(id) {
            // Rollup's CJS interop helper would otherwise land in the maplibre chunk and drag it into the entry
            if (id.includes("commonjsHelpers")) return "cjs-helpers";
            if (id.includes("node_modules/maplibre-gl")) return "maplibre";
            if (id.includes("node_modules/recharts") || id.includes("node_modules/d3-")) return "charts";
            return undefined;
          },
        },
      },
    },
    test: {
      environment: "jsdom",
      include: ["src/**/*.test.{ts,tsx}", "tests/**/*.test.{ts,tsx}"],
      root: fileURLToPath(new URL(".", import.meta.url)),
    },
  };
});
