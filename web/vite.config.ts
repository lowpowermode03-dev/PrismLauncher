import { defineConfig } from "vite";
import type { Connect } from "vite";
import react from "@vitejs/plugin-react";
// @ts-expect-error plain ESM module without type declarations
import { catalogApi } from "./api/catalog.mjs";

// The dev server doubles as the API layer: /api/* is handled by the same
// module the production server (server.mjs) uses, so the browser never has to
// talk to Mojang/Modrinth/Fabric directly (no CORS, no key exposure).
/**
 * The vendored web client (`public/play/`) wants cross-origin isolation for its
 * SharedArrayBuffer paths, but the launcher itself must NOT get COEP: Modrinth
 * icons are cross-origin images and would be blocked. So the headers are scoped
 * to /play/ only, in dev, preview and the production server.
 */
const playIsolationHeaders = (): Connect.NextHandleFunction => (req, res, next) => {
  const { url = "" } = req as unknown as { url?: string };
  // /play and /play/ must boot the client, not the launcher SPA.
  if (url === "/play" || url === "/play/") {
    (req as unknown as { url: string }).url = "/play/index.html";
  }
  if (url.startsWith("/play/") || url === "/play") {
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  }
  next();
};

export default defineConfig({
  plugins: [
    react(),
    {
      name: "prism-web-play-headers",
      configureServer(server) {
        server.middlewares.use(playIsolationHeaders());
      },
      configurePreviewServer(server) {
        server.middlewares.use(playIsolationHeaders());
      },
    },
    {
      name: "prism-web-api",
      configureServer(server) {
        server.middlewares.use(catalogApi());
      },
      configurePreviewServer(server) {
        server.middlewares.use(catalogApi());
      },
    },
  ],
  server: {
    host: "0.0.0.0",
    port: 4173,
    strictPort: true,
    allowedHosts: true,
  },
});
