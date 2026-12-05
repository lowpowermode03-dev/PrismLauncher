/**
 * Serverless health endpoint.
 *
 * On Vercel each file in /api becomes a function. The catalogue routes live in
 * /api/v1/*.mjs and share the router in ./catalog.mjs, which is also mounted by
 * vite.config.ts (dev) and server.mjs (self-hosted). This file exists so the
 * deployment has one trivially cacheable route.
 */
import { catalogApi } from "./catalog.mjs";

const handler = catalogApi();

export default function health(req, res) {
  req.url = "/api/health";
  return handler(req, res, () => {});
}
