import { defineConfig } from "vite";
import type { Connect, Plugin } from "vite";
import react from "@vitejs/plugin-react";
// @ts-expect-error plain ESM module without type declarations
import { catalogApi } from "./api/catalog.mjs";
import { createMcProxy } from "./lib/mcProxy.mjs";
import playConfig from "./public/play/config.json";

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

/**
 * Dev runs the same TCP bridge as production (server.mjs), so "join a server"
 * works identically at localhost and on a real host: the client is told to use
 * this origin as its proxy instead of the public list in config.json.
 */
const env = ((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {}) as Record<
  string,
  string | undefined
>;
const mcProxy = createMcProxy({ allowedPorts: env.PRISM_MC_PROXY_PORTS });

const mcProxyPlugin: Plugin = {
  name: "prism-web-mc-proxy",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (mcProxy.handleRequest(req, res)) return;
      const requestUrl = (req as unknown as { url?: string }).url ?? "";
      if (requestUrl.split("?")[0] === "/play/config.json") {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.end(JSON.stringify({ ...playConfig, defaultProxy: "" }));
        return;
      }
      next();
    });
    server.httpServer?.on("upgrade", (req: unknown, socket: unknown, head: unknown) => {
      const request = req as { url?: string };
      if (!request.url?.startsWith("/api/vm/net/")) return;
      mcProxy.handleUpgrade(req as never, socket as never, head as never);
    });
  },
};

export default defineConfig({
  plugins: [
    react(),
    mcProxyPlugin,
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
