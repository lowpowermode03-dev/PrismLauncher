#!/usr/bin/env node
/**
 * Production server for Prism Web: serves the built SPA from ./dist and mounts
 * the /api catalogue middleware. No dependencies beyond Node 18+.
 *
 *   npm run build && npm start
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { catalogApi } from "./api/catalog.mjs";
import { createMcProxy } from "./lib/mcProxy.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DIST = join(HERE, "dist");
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || "0.0.0.0";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
  ".map": "application/json",
  // Files the vendored web client in public/play needs.
  ".wasm": "application/wasm",
  ".ttf": "font/ttf",
  ".webmanifest": "application/manifest+json",
  ".gamedata": "application/octet-stream",
  ".zip": "application/zip",
};

const api = catalogApi();

/**
 * Online play needs a TCP bridge, exactly like mcraft.fun: upstream's
 * `server.js` mounts net-browserify on its own origin and rewrites /config.json
 * so the client uses `defaultProxy: ""` (i.e. "this host"). We do the same with
 * a dependency-free implementation (lib/mcProxy.mjs). `PRISM_MC_PROXY=0` turns
 * it off and falls back to the static proxy list in public/play/config.json.
 */
const mcProxyEnabled = process.env.PRISM_MC_PROXY !== "0";
const mcProxy = mcProxyEnabled
  ? createMcProxy({
      allowedPorts: process.env.PRISM_MC_PROXY_PORTS || undefined,
      maxConnections: Number(process.env.PRISM_MC_PROXY_CONNECTIONS || 64),
      log: process.env.PRISM_MC_PROXY_LOG === "1",
    })
  : null;

const server = createServer(async (req, res) => {
  // The game client's TCP bridge lives on this origin, so the browser guesses
  // nothing: same host, same port, same TLS, no CORS.
  if (mcProxy?.handleRequest(req, res)) return;

  api(req, res, async () => {
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      const safePath = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
      let filePath = join(DIST, safePath);
      if (filePath.startsWith(DIST) === false) filePath = join(DIST, "index.html");

      let info = await stat(filePath).catch(() => null);
      if (info?.isDirectory()) {
        // /play/ must serve the client's own index, not the launcher SPA.
        filePath = join(filePath, "index.html");
        info = await stat(filePath).catch(() => null);
      }
      if (!info) {
        filePath = join(DIST, "index.html");
        info = await stat(filePath).catch(() => null);
      }

      if (!info) {
        res.statusCode = 404;
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.end("Prism Web is not built yet. Run `npm run build` first.");
        return;
      }

      // Same trick as upstream: hand the client this origin as its proxy.
      if (mcProxy && url.pathname === "/play/config.json") {
        const config = JSON.parse(await readFile(filePath, "utf8"));
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.end(JSON.stringify({ ...config, defaultProxy: "" }));
        return;
      }

      const body = await readFile(filePath);
      const ext = extname(filePath);
      res.statusCode = 200;
      res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
      res.setHeader(
        "Cache-Control",
        ext === ".html" ? "no-cache" : "public, max-age=31536000, immutable",
      );
      // Cross-origin isolation only for the embedded game client: it uses
      // SharedArrayBuffer, while the launcher itself must keep loading
      // cross-origin Modrinth images.
      if (url.pathname.startsWith("/play/")) {
        res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
        res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
        res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      }
      res.end(body);
    } catch (err) {
      res.statusCode = 500;
      res.end(`Server error: ${String(err?.message || err)}`);
    }
  });
});

if (mcProxy) {
  server.on("upgrade", (req, socket, head) => {
    if (!mcProxy.handleUpgrade(req, socket, head)) {
      socket.end("HTTP/1.1 404 Not Found\r\n\r\n");
    }
  });
}

server.listen(PORT, HOST, () => {
  console.log(`Prism Web listening on http://${HOST}:${PORT}`);
});
