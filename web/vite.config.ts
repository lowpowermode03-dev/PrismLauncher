import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// @ts-expect-error plain ESM module without type declarations
import { catalogApi } from "./api/catalog.mjs";

// The dev server doubles as the API layer: /api/* is handled by the same
// module the production server (server.mjs) uses, so the browser never has to
// talk to Mojang/Modrinth/Fabric directly (no CORS, no key exposure).
export default defineConfig({
  plugins: [
    react(),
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
